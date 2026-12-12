import winston from 'winston';
import { env } from './env';

const SECRET_KEYS = new Set([
  'password',
  'passwordhash',
  'newpassword',
  'currentpassword',
  'refreshtoken',
  'accesstoken',
  'token',
  'authorization',
  'cookie',
  'set-cookie',
  'csrftoken',
  'x-csrf-token',
  'x-razorpay-signature',
  'razorpaysignature',
  'keysecret',
  'apisecret',
  'pannumber',
  'pannumberencrypted',
  'aadhaarmasked',
  'bankaccountnumber',
  'bankaccountnumberencrypted',
  'ifsccode',
]);

function maskEmail(value: string): string {
  const [local, domain] = value.split('@');
  if (!domain) return '***';
  const visible = local.slice(0, 1);
  return `${visible}***@${domain}`;
}

function maskPhone(value: string): string {
  const digits = value.replace(/\D/g, '');
  if (digits.length < 4) return '******';
  return `${'*'.repeat(Math.max(digits.length - 4, 2))}${digits.slice(-4)}`;
}

export function redactSensitiveData<T>(input: T, seen = new WeakSet<object>()): T {
  if (input === null || input === undefined) return input;
  if (typeof input !== 'object') return input;
  if (input instanceof Date) return input;
  if (input instanceof Error) {
    return {
      name: input.name,
      message: input.message,
      ...(env.NODE_ENV === 'development' ? { stack: input.stack } : {}),
    } as unknown as T;
  }

  if (seen.has(input as object)) {
    return '[Circular]' as unknown as T;
  }
  seen.add(input as object);

  if (Array.isArray(input)) {
    return input.map((item) => redactSensitiveData(item, seen)) as unknown as T;
  }

  const output: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
    const normalized = key.toLowerCase();
    if (SECRET_KEYS.has(normalized)) {
      output[key] = '[REDACTED]';
    } else if (normalized === 'email' && typeof value === 'string') {
      output[key] = maskEmail(value);
    } else if (
      (normalized === 'phone' || normalized === 'contactphone') &&
      typeof value === 'string'
    ) {
      output[key] = maskPhone(value);
    } else if (normalized === 'venueaddress' && typeof value === 'string') {
      output[key] = '[REDACTED_ADDRESS]';
    } else {
      output[key] = redactSensitiveData(value, seen);
    }
  }
  return output as T;
}

const redactionFormat = winston.format((info) => {
  return redactSensitiveData(info) as winston.Logform.TransformableInfo;
});

export const logger = winston.createLogger({
  level: env.NODE_ENV === 'production' ? 'info' : 'debug',
  silent: env.NODE_ENV === 'test',
  format: winston.format.combine(
    winston.format.timestamp({ format: 'YYYY-MM-DDTHH:mm:ss.SSSZ' }),
    redactionFormat(),
    winston.format.json(),
  ),
  defaultMeta: { service: 'tentkart-api' },
  transports: [new winston.transports.Console()],
});
