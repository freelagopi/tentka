import mongoose from 'mongoose';
import { env } from './env';
import { logger } from './logger';

export interface DbStatusSnapshot {
  connected: boolean;
  readyState: number;
  supportsTransactions: boolean;
  topology: 'replica_set' | 'standalone' | 'unknown';
  indexesVerified: boolean;
}

const dbState: {
  supportsTransactions: boolean;
  topology: 'replica_set' | 'standalone' | 'unknown';
  indexesVerified: boolean;
} = {
  supportsTransactions: false,
  topology: 'unknown',
  indexesVerified: false,
};

export async function detectTopologyCapabilities(): Promise<{
  supportsTransactions: boolean;
  topology: 'replica_set' | 'standalone' | 'unknown';
}> {
  if (mongoose.connection.readyState !== 1 || !mongoose.connection.db) {
    return { supportsTransactions: false, topology: 'unknown' };
  }

  try {
    const hello = await mongoose.connection.db.admin().command({ hello: 1 });
    const isReplicaSet = Boolean(hello.setName || hello.isreplicaset);
    dbState.supportsTransactions = isReplicaSet;
    dbState.topology = isReplicaSet ? 'replica_set' : 'standalone';
    return { supportsTransactions: dbState.supportsTransactions, topology: dbState.topology };
  } catch (error) {
    logger.warn('Failed to query MongoDB hello topology command', { error });
    return { supportsTransactions: false, topology: 'unknown' };
  }
}

export async function ensureCriticalIndexes(): Promise<void> {
  const registeredModels = Object.values(mongoose.models);
  for (const model of registeredModels) {
    await model.syncIndexes();
  }
  dbState.indexesVerified = true;
  logger.info('Verified Mongoose indexes across registered models', {
    modelCount: registeredModels.length,
  });
}

export async function connectDatabase(uri: string = env.MONGO_URI): Promise<void> {
  mongoose.set('strictQuery', true);
  await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 10000,
  });

  const capabilities = await detectTopologyCapabilities();
  if (!capabilities.supportsTransactions) {
    if (env.NODE_ENV === 'production' || !env.ALLOW_STANDALONE_MONGO_FALLBACK) {
      await mongoose.disconnect();
      throw new Error(
        'MongoDB Replica Set is required for multi-document ACID transactions (ALLOW_STANDALONE_MONGO_FALLBACK is disabled).',
      );
    }
    logger.warn(
      'Connected to standalone MongoDB instance without replica set. Multi-document ACID transactions require a Replica Set.',
      { topology: capabilities.topology },
    );
  } else {
    logger.info('Connected to MongoDB Replica Set with ACID transaction support', {
      topology: capabilities.topology,
    });
  }

  await ensureCriticalIndexes();
}

export async function disconnectDatabase(): Promise<void> {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
  dbState.supportsTransactions = false;
  dbState.topology = 'unknown';
  dbState.indexesVerified = false;
}

export function getDbStatus(): DbStatusSnapshot {
  return {
    connected: mongoose.connection.readyState === 1,
    readyState: mongoose.connection.readyState,
    supportsTransactions: dbState.supportsTransactions,
    topology: dbState.topology,
    indexesVerified: dbState.indexesVerified,
  };
}
