import { v2 as cloudinary } from 'cloudinary';
import { env } from './env';
import { AppError, BadRequestError } from '../utils/AppError';

export type AllowedMediaMime = 'image/jpeg' | 'image/png' | 'image/webp' | 'application/pdf';

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB

export function isCloudinaryConfigured(): boolean {
  return Boolean(
    env.CLOUDINARY_CLOUD_NAME.trim() &&
    env.CLOUDINARY_API_KEY.trim() &&
    env.CLOUDINARY_API_SECRET.trim(),
  );
}

function configureCloudinary(): void {
  if (!isCloudinaryConfigured()) {
    throw new AppError(
      503,
      'CLOUDINARY_NOT_CONFIGURED',
      'Cloudinary credentials (CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET) are not configured. Insecure public fallback is disallowed.',
    );
  }

  cloudinary.config({
    cloud_name: env.CLOUDINARY_CLOUD_NAME,
    api_key: env.CLOUDINARY_API_KEY,
    api_secret: env.CLOUDINARY_API_SECRET,
    secure: true,
  });
}

/**
 * Inspects file header magic bytes rather than trusting HTTP Content-Type or filename extension.
 */
export function detectAllowedMagicMime(buffer: Buffer, allowPdf: boolean): AllowedMediaMime | null {
  if (!buffer || buffer.length < 12) return null;

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'image/png';
  }

  // WEBP: "RIFF" .... "WEBP"
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }

  // PDF: "%PDF-" (allowed strictly for private KYC documents, never equipment images)
  if (allowPdf && buffer.subarray(0, 5).toString('ascii') === '%PDF-') {
    return 'application/pdf';
  }

  return null;
}

export interface UploadedCloudinaryAsset {
  publicId: string;
  url?: string;
  resourceType: string;
  deliveryType: 'upload' | 'authenticated';
  mimeType: AllowedMediaMime;
  sizeBytes: number;
}

function uploadBufferToCloudinary(
  buffer: Buffer,
  options: Record<string, unknown>,
): Promise<{ public_id: string; secure_url: string; resource_type: string }> {
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(options, (error, result) => {
      if (error || !result) {
        reject(error || new Error('Cloudinary upload failed without result'));
        return;
      }
      resolve({
        public_id: result.public_id,
        secure_url: result.secure_url,
        resource_type: result.resource_type,
      });
    });
    stream.end(buffer);
  });
}

export async function uploadPublicMarketplaceImage(params: {
  buffer: Buffer;
  folder: string;
  declaredMime?: string;
}): Promise<UploadedCloudinaryAsset> {
  if (params.buffer.length > MAX_UPLOAD_BYTES) {
    throw new BadRequestError(
      'Uploaded file exceeds maximum allowed size of 5 MB',
      'FILE_TOO_LARGE',
    );
  }

  const detectedMime = detectAllowedMagicMime(params.buffer, false);
  if (!detectedMime) {
    throw new BadRequestError(
      'Invalid image file signature. Only JPEG, PNG, and WEBP images are permitted.',
      'INVALID_FILE_SIGNATURE',
    );
  }

  configureCloudinary();

  const result = await uploadBufferToCloudinary(params.buffer, {
    folder: params.folder,
    resource_type: 'image',
    type: 'upload',
  });

  return {
    publicId: result.public_id,
    url: result.secure_url,
    resourceType: result.resource_type,
    deliveryType: 'upload',
    mimeType: detectedMime,
    sizeBytes: params.buffer.length,
  };
}

export async function uploadPrivateKycDocument(params: {
  buffer: Buffer;
  vendorId: string;
  docType: string;
}): Promise<UploadedCloudinaryAsset> {
  if (params.buffer.length > MAX_UPLOAD_BYTES) {
    throw new BadRequestError('KYC file exceeds maximum allowed size of 5 MB', 'FILE_TOO_LARGE');
  }

  const detectedMime = detectAllowedMagicMime(params.buffer, true);
  if (!detectedMime) {
    throw new BadRequestError(
      'Invalid KYC document signature. Only JPEG, PNG, WEBP, or PDF files are permitted.',
      'INVALID_FILE_SIGNATURE',
    );
  }

  configureCloudinary();

  const resourceType = detectedMime === 'application/pdf' ? 'raw' : 'image';
  const result = await uploadBufferToCloudinary(params.buffer, {
    folder: `tentkart/kyc-private/${params.vendorId}`,
    resource_type: resourceType,
    type: 'authenticated',
    access_mode: 'authenticated',
    tags: ['kyc', params.docType],
  });

  // Intentionally omit permanent public secure_url from return value
  return {
    publicId: result.public_id,
    resourceType: result.resource_type,
    deliveryType: 'authenticated',
    mimeType: detectedMime,
    sizeBytes: params.buffer.length,
  };
}

export function generatePrivateKycSignedUrl(params: {
  publicId: string;
  resourceType: string;
  ttlSeconds?: number;
}): { signedUrl: string; expiresAtUtc: string } {
  configureCloudinary();
  const ttl = params.ttlSeconds ?? 60;
  const expiresAtEpoch = Math.floor(Date.now() / 1000) + ttl;

  const signedUrl = cloudinary.url(params.publicId, {
    resource_type: params.resourceType,
    type: 'authenticated',
    sign_url: true,
    secure: true,
    expires_at: expiresAtEpoch,
  });

  return {
    signedUrl,
    expiresAtUtc: new Date(expiresAtEpoch * 1000).toISOString(),
  };
}
