import { execSync } from 'child_process';

const E2E_MONGO_URI =
  process.env.E2E_MONGO_URI || 'mongodb://127.0.0.1:27018/tentkart_e2e?replicaSet=rs0';

export default async function globalSetup() {
  // 1. Ensure local Windows MongoDB rs0 replica set is running
  execSync('npm run dev:db', { stdio: 'inherit' });

  // 2. Seed isolated E2E database (never touches tentkart_dev) & reset test state
  execSync('npm run seed:dev --workspace=@tentkart/server', {
    stdio: 'inherit',
    env: {
      ...process.env,
      MONGO_URI: E2E_MONGO_URI,
      ALLOW_STANDALONE_MONGO_FALLBACK: 'false',
    },
  });

  // 3. Provision disposable E2E Super Admin via controlled seedAdmin CLI
  execSync('npm run seed:admin --workspace=@tentkart/server', {
    stdio: 'inherit',
    env: {
      ...process.env,
      MONGO_URI: E2E_MONGO_URI,
      ALLOW_STANDALONE_MONGO_FALLBACK: 'false',
      SEED_ADMIN_EMAIL: process.env.E2E_ADMIN_EMAIL || 'e2e.superadmin@tentkart.local',
      SEED_ADMIN_PHONE: process.env.E2E_ADMIN_PHONE || '9000099999',
      SEED_ADMIN_PASSWORD: process.env.E2E_ADMIN_PASSWORD || 'E2eAdmin@2026!',
    },
  });
}
