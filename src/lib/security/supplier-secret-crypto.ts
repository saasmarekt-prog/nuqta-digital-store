import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'

const ALGORITHM = 'aes-256-gcm'
const NONCE_BYTES = 12
const AUTH_TAG_BYTES = 16

export type EncryptedSupplierSecret = {
  ciphertext: string
  nonce: string
  keyVersion: string
}

function readEncryptionKey(): Buffer {
  const value = process.env.GIFT_CARD_ENCRYPTION_KEY?.trim()
  if (!value || !/^[0-9a-fA-F]{64}$/.test(value)) {
    throw new Error('GIFT_CARD_ENCRYPTION_KEY must be configured as 64 hexadecimal characters.')
  }
  return Buffer.from(value, 'hex')
}

function currentKeyVersion(): string {
  const version = process.env.GIFT_CARD_ENCRYPTION_KEY_VERSION?.trim() || 'v1'
  if (!/^v[1-9][0-9]*$/.test(version)) throw new Error('Invalid encryption key version.')
  return version
}

/** Encrypt arbitrary supplier response text; callers must never log plaintext. */
export function encryptSupplierSecret(value: string): EncryptedSupplierSecret {
  if (typeof value !== 'string' || value.length < 1 || Buffer.byteLength(value, 'utf8') > 16384) {
    throw new Error('Invalid supplier secret payload.')
  }
  const nonce = randomBytes(NONCE_BYTES)
  const cipher = createCipheriv(ALGORITHM, readEncryptionKey(), nonce)
  const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final(), cipher.getAuthTag()])
  return {
    ciphertext: '\\x' + encrypted.toString('hex'),
    nonce: '\\x' + nonce.toString('hex'),
    keyVersion: currentKeyVersion(),
  }
}

/** Decrypt only inside trusted server-side workers. */
export function decryptSupplierSecret(value: EncryptedSupplierSecret): string {
  if (!value || value.keyVersion !== currentKeyVersion()) {
    throw new Error('Unsupported supplier encryption key version.')
  }
  const parseBytea = (input: string, field: string) => {
    if (typeof input !== 'string' || !/^\\\\x(?:[0-9a-fA-F]{2})+$/.test(input)) {
      throw new Error('Invalid supplier encrypted ' + field + '.')
    }
    return Buffer.from(input.slice(2), 'hex')
  }
  const ciphertext = parseBytea(value.ciphertext, 'ciphertext')
  const nonce = parseBytea(value.nonce, 'nonce')
  if (nonce.length !== NONCE_BYTES || ciphertext.length <= AUTH_TAG_BYTES) {
    throw new Error('Invalid supplier encrypted payload.')
  }
  const decipher = createDecipheriv(ALGORITHM, readEncryptionKey(), nonce)
  decipher.setAuthTag(ciphertext.subarray(-AUTH_TAG_BYTES))
  return Buffer.concat([
    decipher.update(ciphertext.subarray(0, -AUTH_TAG_BYTES)),
    decipher.final(),
  ]).toString('utf8')
}
