import { createCipheriv, createDecipheriv, randomBytes } from 'crypto'

/**
 * AES-256-GCM envelope for broker credentials.
 * Key: SMRT_CREDENTIALS_KEY = 32 bytes encoded as base64 (44 chars) or hex (64 chars).
 * Fails closed: without a valid key nothing is encrypted and nothing is stored.
 */

export interface EncryptedPayload {
  iv: string
  tag: string
  data: string
}

export class CredentialVaultError extends Error {
  constructor(message: string, readonly code: 'key_missing' | 'key_invalid' | 'decrypt_failed') {
    super(message)
    this.name = 'CredentialVaultError'
  }
}

export function loadVaultKey(env: { SMRT_CREDENTIALS_KEY?: string } = process.env as { SMRT_CREDENTIALS_KEY?: string }): Buffer {
  const raw = env.SMRT_CREDENTIALS_KEY?.trim()
  if (!raw) {
    throw new CredentialVaultError(
      'SMRT_CREDENTIALS_KEY is not configured. Generate one with: openssl rand -base64 32',
      'key_missing',
    )
  }
  const isHex = /^[0-9a-fA-F]{64}$/.test(raw)
  const key = isHex ? Buffer.from(raw, 'hex') : Buffer.from(raw, 'base64')
  if (key.length !== 32) {
    throw new CredentialVaultError('SMRT_CREDENTIALS_KEY must decode to exactly 32 bytes.', 'key_invalid')
  }
  return key
}

export function encryptSecret(plaintext: string, key: Buffer): EncryptedPayload {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const data = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()])
  return {
    iv: iv.toString('base64'),
    tag: cipher.getAuthTag().toString('base64'),
    data: data.toString('base64'),
  }
}

export function decryptSecret(payload: EncryptedPayload, key: Buffer): string {
  try {
    const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(payload.iv, 'base64'))
    decipher.setAuthTag(Buffer.from(payload.tag, 'base64'))
    return Buffer.concat([
      decipher.update(Buffer.from(payload.data, 'base64')),
      decipher.final(),
    ]).toString('utf8')
  } catch {
    throw new CredentialVaultError('Stored credentials could not be decrypted with the current key.', 'decrypt_failed')
  }
}

/** Shows only the last 4 characters of an identifier, for display. */
export function maskSecret(value: string): string {
  const trimmed = value.trim()
  if (trimmed.length <= 4) return '••••'
  return `••••${trimmed.slice(-4)}`
}
