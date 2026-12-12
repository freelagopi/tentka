import { spawn } from 'child_process';
import fs from 'fs';
import net from 'net';
import path from 'path';
import mongoose from 'mongoose';

const MONGOD_BIN =
  process.env.MONGOD_BIN || 'C:\\Program Files\\MongoDB\\Server\\8.2\\bin\\mongod.exe';
const RS_PORT = Number(process.env.DEV_MONGO_RS_PORT || 27018);
const RS_NAME = process.env.DEV_MONGO_RS_NAME || 'rs0';
const DB_PATH = path.resolve(process.cwd(), '../.mongodb-data/rs0');
const LOG_PATH = path.resolve(process.cwd(), '../.mongodb-data/mongod-rs0.log');

function isPortListening(port: number, host = '127.0.0.1'): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    socket.setTimeout(1000);
    socket.once('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.once('timeout', () => {
      socket.destroy();
      resolve(false);
    });
    socket.once('error', () => {
      socket.destroy();
      resolve(false);
    });
    socket.connect(port, host);
  });
}

async function waitForPort(port: number, timeoutMs = 15000): Promise<void> {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (await isPortListening(port)) return;
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`Timed out waiting for mongod on 127.0.0.1:${port}`);
}

async function ensureReplicaSetInitiated(): Promise<void> {
  const conn = await mongoose
    .createConnection(`mongodb://127.0.0.1:${RS_PORT}/admin?directConnection=true`, {
      serverSelectionTimeoutMS: 5000,
    })
    .asPromise();

  try {
    const admin = conn.db!.admin();
    try {
      const status = await admin.command({ replSetGetStatus: 1 });
      if (status.ok === 1) {
        console.log(`[dev:db] Replica set "${RS_NAME}" already initialized on port ${RS_PORT}.`);
        return;
      }
    } catch {
      console.log(`[dev:db] Initiating single-node replica set "${RS_NAME}" on port ${RS_PORT}...`);
      await admin.command({
        replSetInitiate: {
          _id: RS_NAME,
          members: [{ _id: 0, host: `127.0.0.1:${RS_PORT}` }],
        },
      });
    }

    // Wait for PRIMARY election
    for (let i = 0; i < 30; i += 1) {
      const hello = await admin.command({ hello: 1 });
      if (hello.isWritablePrimary || hello.ismaster) {
        console.log(
          `[dev:db] Replica set "${RS_NAME}" is PRIMARY and ready for ACID transactions.`,
        );
        return;
      }
      await new Promise((r) => setTimeout(r, 300));
    }
    throw new Error('Timed out waiting for replica set PRIMARY election.');
  } finally {
    await conn.close();
  }
}

async function main(): Promise<void> {
  fs.mkdirSync(DB_PATH, { recursive: true });

  const alreadyUp = await isPortListening(RS_PORT);
  if (!alreadyUp) {
    if (!fs.existsSync(MONGOD_BIN)) {
      throw new Error(`MongoDB binary not found at "${MONGOD_BIN}". Set MONGOD_BIN env var.`);
    }

    console.log(`[dev:db] Starting mongod (${RS_NAME}) on 127.0.0.1:${RS_PORT}...`);
    const child = spawn(
      MONGOD_BIN,
      [
        '--replSet',
        RS_NAME,
        '--port',
        String(RS_PORT),
        '--bind_ip',
        '127.0.0.1',
        '--dbpath',
        DB_PATH,
        '--logpath',
        LOG_PATH,
        '--logappend',
      ],
      {
        detached: true,
        stdio: 'ignore',
      },
    );
    child.unref();
    await waitForPort(RS_PORT, 20000);
  }

  await ensureReplicaSetInitiated();
}

main().catch((err) => {
  console.error('[dev:db] Failed to start local MongoDB replica set:', err);
  process.exit(1);
});
