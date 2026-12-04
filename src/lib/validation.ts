export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024; // 10 MB

export const ALLOWED_ATTACHMENT_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'application/pdf',
  'text/plain',
  'text/markdown',
  'application/json',
]);

export interface ValidationResult<T> {
  ok: true;
  data: T;
}

export interface ValidationFailure {
  ok: false;
  error: string;
}

export function sanitizeFileName(name: string): string {
  return name
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/_{2,}/g, '_')
    .slice(0, 120);
}

export function validateAttachmentFile(file: {
  name: string;
  type: string;
  size: number;
}): ValidationResult<{ safeName: string; mimeType: string; size: number }> | ValidationFailure {
  if (!file.name.trim()) {
    return { ok: false, error: 'File name cannot be empty.' };
  }
  if (file.size <= 0 || file.size > MAX_ATTACHMENT_BYTES) {
    return {
      ok: false,
      error: `File size must be between 1 byte and ${Math.round(MAX_ATTACHMENT_BYTES / (1024 * 1024))} MB.`,
    };
  }
  if (!ALLOWED_ATTACHMENT_MIME_TYPES.has(file.type)) {
    return {
      ok: false,
      error: `Unsupported file type "${file.type || 'unknown'}". Allowed: PNG, JPEG, WebP, GIF, PDF, TXT, MD, JSON.`,
    };
  }
  return {
    ok: true,
    data: {
      safeName: sanitizeFileName(file.name),
      mimeType: file.type,
      size: file.size,
    },
  };
}

export function validateChatBody(content: string): ValidationResult<string> | ValidationFailure {
  const trimmed = content.trim();
  if (!trimmed) {
    return { ok: false, error: 'Message cannot be empty.' };
  }
  if (trimmed.length > 4000) {
    return { ok: false, error: 'Message exceeds 4,000 characters.' };
  }
  return { ok: true, data: trimmed };
}

export function validateProfileUpdate(input: {
  full_name?: string;
  role_title?: string;
  bio?: string;
}): ValidationResult<typeof input> | ValidationFailure {
  if (input.full_name !== undefined && input.full_name.trim().length < 2) {
    return { ok: false, error: 'Full name must be at least 2 characters.' };
  }
  if (input.bio !== undefined && input.bio.length > 600) {
    return { ok: false, error: 'Bio must be 600 characters or fewer.' };
  }
  return { ok: true, data: input };
}
