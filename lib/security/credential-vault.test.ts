import { describe, expect, it } from 'vitest'
import { randomBytes } from 'crypto'
import { CredentialVaultError, decryptSecret, encryptSecret, loadVaultKey, maskSecret } from './credential-vault'

const key = randomBytes(32)

describe('credential vault', () => {
  it('round-trips a payload and never stores plaintext', () => {
    const payload = encryptSecret('{"apiSecret":"super-secret-value"}', key)
    expect(JSON.stringify(payload)).not.toContain('super-secret-value')
    expect(decryptSecret(payload, key)).toBe('{"apiSecret":"super-secret-value"}')
  })

  it('fails with decrypt_failed when the key or ciphertext is wrong', () => {
    const payload = encryptSecret('secret', key)
    expect(() => decryptSecret(payload, randomBytes(32))).toThrow(CredentialVaultError)
    expect(() => decryptSecret({ ...payload, tag: Buffer.alloc(16).toString('base64') }, key)).toThrow(/decrypted/)
  })

  it('fails closed when the key is missing or malformed', () => {
    expect(() => loadVaultKey({})).toThrow(expect.objectContaining({ code: 'key_missing' }))
    expect(() => loadVaultKey({ SMRT_CREDENTIALS_KEY: 'abc' })).toThrow(expect.objectContaining({ code: 'key_invalid' }))
  })

  it('accepts base64 and hex 32-byte keys', () => {
    expect(loadVaultKey({ SMRT_CREDENTIALS_KEY: key.toString('base64') }).equals(key)).toBe(true)
    expect(loadVaultKey({ SMRT_CREDENTIALS_KEY: key.toString('hex') }).equals(key)).toBe(true)
  })

  it('masks identifiers to their last four characters', () => {
    expect(maskSecret('abcdefgh1234')).toBe('••••1234')
    expect(maskSecret('abc')).toBe('••••')
  })
})
