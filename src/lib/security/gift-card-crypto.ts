import 'server-only'

import { createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'

const ALGORITHM = 'aes-256-gcm'
const NONCE_BYTES = 12
const TAG_BYTES = 16
const DEFAULT_KEY_VERSION = 'v1'
const KEY_VERSION_PATTERN = /^v([1-9][0-9]*)$/

export type EncryptedGiftCardCode = {
  ciphertext: Buffer
  nonce: Buffer
  keyVersion: string
  codeHmac: string
  codeLast4: string
}

function keyFromValue(name: string, value: string | undefined): Buffer {
  const normalized = value?.trim()
  if (!normalized || !/^[0-9a-fA-F]{64}$/.test(normalized)) {
    throw new Error(name + ' must be configured as exactly 64 hexadecimal characters (32 bytes).')
  }
  return Buffer.from(normalized, 'hex')
}

function currentKeyVersion(): string {
  const version = process.env.GIFT_CARD_ENCRYPTION_KEY_VERSION?.trim() || DEFAULT_KEY_VERSION
  if (!KEY_VERSION_PATTERN.test(version)) {
    throw new Error('GIFT_CARD_ENCRYPTION_KEY_VERSION must use the format v1, v2, and so on.')
  }
  return version
}

function encryptionKeyForVersion(version: string): Buffer {
  if (!KEY_VERSION_PATTERN.test(version)) {
    throw new Error('Invalid encrypted gift-card key version.')
  }

  const activeVersion = currentKeyVersion()
  if (version === activeVersion) {
    return keyFromValue('GIFT_CARD_ENCRYPTION_KEY', process.env.GIFT_CARD_ENCRYPTION_KEY)
  }

  // Keep previous keys under versioned names when rotating:
  // GIFT_CARD_ENCRYPTION_KEY_V1, GIFT_CARD_ENCRYPTION_KEY_V2, etc.
  const historicalName = 'GIFT_CARD_ENCRYPTION_KEY_' + version.toUpperCase()
  return keyFromValue(historicalName, process.env[historicalName])
}

function hmacKey(): Buffer {
  return keyFromValue('GIFT_CARD_HMAC_SECRET', process.env.GIFT_CARD_HMAC_SECRET)
}

function normalizeCode(value: string): string {
  if (typeof value !== 'string') throw new Error('Invalid gift-card code.')
  const normalized = value.normalize('NFKC').trim()
  if (normalized.length < 4 || normalized.length > 256 || /[\u0000-\u001F\u007F]/.test(normalized)) {
    throw new Error('Invalid gift-card code format.')
  }
  return normalized
}

function toBuffer(value: Buffer | string): Buffer {
  if (Buffer.isBuffer(value)) return value
  if (typeof value !== 'string' || !/^\\x(?:[0-9a-fA-F]{2})+$/.test(value)) {
    throw new Error('Invalid encrypted gift-card payload.')
  }
  return Buffer.from(value.slice(2), 'hex')
}

export function encryptGiftCardCode(value: string): EncryptedGiftCardCode {
  const code = normalizeCode(value)
  const keyVersion = currentKeyVersion()
  const encryptionKey = encryptionKeyForVersion(keyVersion)
  const nonce = randomBytes(NONCE_BYTES)
  const cipher = createCipheriv(ALGORITHM, encryptionKey, nonce)
  const body = Buffer.concat([cipher.update(code, 'utf8'), cipher.final()])
  const ciphertext = Buffer.concat([body, cipher.getAuthTag()])

  return {
    ciphertext,
    nonce,
    keyVersion,
    codeHmac: createHmac('sha256', hmacKey()).update(code, 'utf8').digest('hex'),
    codeLast4: Array.from(code).slice(-4).join(''),
  }
}

export function decryptGiftCardCode(payload: {
  ciphertext: Buffer | string
  nonce: Buffer | string
  keyVersion: string
}): string {
  if (!payload || typeof payload.keyVersion !== 'string') {
    throw new Error('Gift-card key version is required to decrypt this payload.')
  }

  const ciphertext = toBuffer(payload.ciphertext)
  const nonce = toBuffer(payload.nonce)
  if (nonce.length !== NONCE_BYTES || ciphertext.length <= TAG_BYTES) {
    throw new Error('Invalid encrypted gift-card payload.')
  }

  const decipher = createDecipheriv(ALGORITHM, encryptionKeyForVersion(payload.keyVersion), nonce)
  decipher.setAuthTag(ciphertext.subarray(-TAG_BYTES))
  return Buffer.concat([
    decipher.update(ciphertext.subarray(0, -TAG_BYTES)),
    decipher.final(),
  ]).toString('utf8')
}

export function verifyGiftCardCode(value: string, storedHmac: string): boolean {
  if (typeof storedHmac !== 'string' || !/^[0-9a-f]{64}$/i.test(storedHmac)) return false

  const code = normalizeCode(value)
  const expected = Buffer.from(
    createHmac('sha256', hmacKey()).update(code, 'utf8').digest('hex'),
    'hex',
  )
  const actual = Buffer.from(storedHmac, 'hex')
  return expected.length === actual.length && timingSafeEqual(expected, actual)
}
