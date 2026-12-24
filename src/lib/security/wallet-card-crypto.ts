import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto'

const ALGORITHM = 'aes-256-gcm'
const NONCE_BYTES = 12
const AUTH_TAG_BYTES = 16
const CARD_CODE_MIN_LENGTH = 8
const CARD_CODE_MAX_LENGTH = 128

export type EncryptedWalletCardCode = {
  ciphertext: string
  nonce: string
  keyVersion: string
}

function readHexKey(name: 'WALLET_CARD_HMAC_SECRET' | 'WALLET_CARD_ENCRYPTION_KEY'): Buffer {
  const value = process.env[name]?.trim()
  if (!value || !/^[0-9a-fA-F]{64}$/.test(value)) {
    throw new Error(name + ' must be configured as exactly 64 hexadecimal characters (32 bytes).')
  }
  return Buffer.from(value, 'hex')
}

function currentEncryptionKeyVersion(): string {
  const version = process.env.WALLET_CARD_ENCRYPTION_KEY_VERSION?.trim() || 'v1'
  if (!/^v[1-9][0-9]*$/.test(version)) {
    throw new Error('WALLET_CARD_ENCRYPTION_KEY_VERSION must use the format v1, v2, etc.')
  }
  return version
}

function normalizeCardCode(value: string): string {
  const normalized = value.trim().replace(/[\\s-]/g, '').toUpperCase()
  if (
    normalized.length < CARD_CODE_MIN_LENGTH ||
    normalized.length > CARD_CODE_MAX_LENGTH ||
    !/^[A-Z0-9]+$/.test(normalized)
  ) {
    throw new Error('Invalid wallet card code format.')
  }
  return normalized
}

function asByteaBuffer(value: string | Buffer, field: string): Buffer {
  if (Buffer.isBuffer(value)) return value
  if (typeof value !== 'string' || !/^\\\\x(?:[0-9a-fA-F]{2})+$/.test(value)) {
    throw new Error('Invalid encrypted wallet card ' + field + ' format.')
  }
  return Buffer.from(value.slice(2), 'hex')
}

/** Store only this deterministic HMAC in wallet_topup_cards.code_hmac. */
export function hashWalletCardCode(code: string): string {
  const key = readHexKey('WALLET_CARD_HMAC_SECRET')
  return createHmac('sha256', key).update(normalizeCardCode(code), 'utf8').digest('hex')
}

export function verifyWalletCardCode(code: string, storedHmacHex: string): boolean {
  if (!/^[0-9a-fA-F]{64}$/.test(storedHmacHex)) return false
  const calculated = Buffer.from(hashWalletCardCode(code), 'hex')
  const stored = Buffer.from(storedHmacHex, 'hex')
  return calculated.length === stored.length && timingSafeEqual(calculated, stored)
}

/** AES-256-GCM; ciphertext includes the 16-byte authentication tag. */
export function encryptWalletCardCode(code: string): EncryptedWalletCardCode {
  const key = readHexKey('WALLET_CARD_ENCRYPTION_KEY')
  const nonce = randomBytes(NONCE_BYTES)
  const cipher = createCipheriv(ALGORITHM, key, nonce)
  const encrypted = Buffer.concat([
    cipher.update(normalizeCardCode(code), 'utf8'),
    cipher.final(),
    cipher.getAuthTag(),
  ])
  return {
    ciphertext: '\\\\x' + encrypted.toString('hex'),
    nonce: '\\\\x' + nonce.toString('hex'),
    keyVersion: currentEncryptionKeyVersion(),
  }
}

/**
 * Decrypt only in trusted server code. This deployment intentionally supports
 * only the configured active key version; unknown/retired versions fail closed.
 * Multi-key rotation requires a version-to-secret keyring before old keys rotate.
 */
export function decryptWalletCardCode(
  encrypted: Pick<EncryptedWalletCardCode, 'ciphertext' | 'nonce'> & { keyVersion: string },
): string {
  if (!/^v[1-9][0-9]*$/.test(encrypted.keyVersion) ||
      encrypted.keyVersion !== currentEncryptionKeyVersion()) {
    throw new Error('Unsupported wallet card encryption key version.')
  }
  const key = readHexKey('WALLET_CARD_ENCRYPTION_KEY')
  const ciphertext = asByteaBuffer(encrypted.ciphertext, 'ciphertext')
  const nonce = asByteaBuffer(encrypted.nonce, 'nonce')
  if (nonce.length !== NONCE_BYTES || ciphertext.length <= AUTH_TAG_BYTES) {
    throw new Error('Invalid encrypted wallet card payload.')
  }
  const body = ciphertext.subarray(0, -AUTH_TAG_BYTES)
  const authTag = ciphertext.subarray(-AUTH_TAG_BYTES)
  const decipher = createDecipheriv(ALGORITHM, key, nonce)
  decipher.setAuthTag(authTag)
  return Buffer.concat([decipher.update(body), decipher.final()]).toString('utf8')
}
