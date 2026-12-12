import bcrypt from 'bcryptjs';
import { connectDatabase, disconnectDatabase } from '../config/db';
import { env } from '../config/env';
import { recordAuditLog } from '../modules/audit/audit.service';
import { indianPhoneSchema, strongPasswordSchema } from '../modules/auth/auth.validation';
import { UserModel } from '../modules/users/user.model';
import { runWithRetryTransaction } from '../utils/transaction';

export interface ProvisionSuperAdminParams {
  email: string;
  phone: string;
  password: string;
  fullName?: string;
  rotatePasswordIfExists?: boolean;
}

/**
 * Controlled server-side Super Admin provisioning helper.
 * Shared by `seed:admin` and dev/staging `seed:demo` CLI scripts.
 * Never exposed via HTTP routes.
 */
export async function provisionSuperAdminAccount(params: ProvisionSuperAdminParams): Promise<{
  userId: string;
  email: string;
  created: boolean;
}> {
  const email = params.email.trim().toLowerCase();
  const phone = params.phone.trim();
  const password = params.password;

  if (!email || !phone || !password) {
    throw new Error(
      'Controlled Super Admin provisioning requires email, phone, and password values.',
    );
  }

  indianPhoneSchema.parse(phone);
  strongPasswordSchema.parse(password);

  const passwordHash = await bcrypt.hash(password, 12);

  return runWithRetryTransaction(async (session) => {
    const existing = await UserModel.findOne({ email }).session(session);
    if (existing) {
      if (existing.role !== 'SUPER_ADMIN') {
        throw new Error(`Account ${email} exists with non-admin role ${existing.role}`);
      }

      if (params.rotatePasswordIfExists) {
        existing.passwordHash = passwordHash;
        existing.phone = phone;
        existing.isActive = true;
        existing.isEmailVerified = true;
        if (params.fullName) {
          existing.fullName = params.fullName;
        }
        await existing.save({ session });

        await recordAuditLog({
          actorId: existing._id,
          actorRole: 'SYSTEM_CLI',
          action: 'SUPER_ADMIN_CREDENTIALS_ROTATED',
          entityType: 'User',
          entityId: existing._id.toString(),
          metadata: { email },
          session,
        });
      }

      return { userId: existing._id.toString(), email, created: false };
    }

    const [admin] = await UserModel.create(
      [
        {
          fullName: params.fullName || 'TentKart Super Admin',
          email,
          phone,
          passwordHash,
          role: 'SUPER_ADMIN',
          isActive: true,
          isEmailVerified: true,
        },
      ],
      { session },
    );

    await recordAuditLog({
      actorId: admin._id,
      actorRole: 'SYSTEM_CLI',
      action: 'SUPER_ADMIN_PROVISIONED',
      entityType: 'User',
      entityId: admin._id.toString(),
      metadata: { email },
      session,
    });

    return { userId: admin._id.toString(), email, created: true };
  });
}

async function main(): Promise<void> {
  const email = env.SEED_ADMIN_EMAIL.trim().toLowerCase();
  const phone = env.SEED_ADMIN_PHONE.trim();
  const password = env.SEED_ADMIN_PASSWORD;

  if (!email || !phone || !password) {
    throw new Error(
      'Controlled Super Admin provisioning requires SEED_ADMIN_EMAIL, SEED_ADMIN_PHONE, and SEED_ADMIN_PASSWORD env vars.',
    );
  }

  await connectDatabase(env.MONGO_URI);

  try {
    const result = await provisionSuperAdminAccount({ email, phone, password });
    if (result.created) {
      console.log(`[seed:admin] Provisioned SUPER_ADMIN account cleanly for ${result.email}.`);
    } else {
      console.log(`[seed:admin] SUPER_ADMIN "${result.email}" already provisioned.`);
    }
  } finally {
    await disconnectDatabase();
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.error('[seed:admin] Failed:', err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
}
