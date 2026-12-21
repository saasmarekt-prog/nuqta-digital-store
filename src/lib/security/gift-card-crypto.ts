import 'server-only'

import { createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'

const ALGORITHM = 'aes-256-gcm'
const NONCE_BYTES = 12
const TAG_BYTES = 16

export type EncryptedGiftCardCode = {
  ciphertext: Buffer
  nonce: Buffer
  keyVersion: string
  codeHmac: string
  codeLast4: string
}

function keyFromEnv(name: 'GIFT_CARD_ENCRYPTION_KEY' | 'GIFT_CARD_HMAC_SECRET'): Buffer {
  const value = process.env[name]?.trim()
  if (!value || !/^[0-9a-fA-F]{64}$/.test(value)) {
    throw new Error(name + ' must be configured as exactly 64 hexadecimal characters (32 bytes).')
  }
  return Buffer.from(value, 'hex')
}

function normalizeCode(value: string): string {
  if (typeof value !== 'string') throw new Error('Invalid gift-card code.')
  const normalized = value.normalize('NFKC').trim()
  if (normalized.length < 4 || normalized.length > 256 || /[\\u0000-\\u001F\\u007F]/.test(normalized)) {
    throw new Error('Invalid gift-card code format.')
  }
  return normalized
}

export function encryptGiftCardCode(value: string): EncryptedGiftCardCode {
  const code = normalizeCode(value)
  const encryptionKey = keyFromEnv('GIFT_CARD_ENCRYPTION_KEY')
  const hmacKey = keyFromEnv('GIFT_CARD_HMAC_SECRET')
  const nonce = randomBytes(NONCE_BYTES)
  const cipher = createCipheriv(ALGORITHM, encryptionKey, nonce)
  const body = Buffer.concat([cipher.update(code, 'utf8'), cipher.final()])
  const ciphertext = Buffer.concat([body, cipher.getAuthTag()])
  return {
    ciphertext,
    nonce,
    keyVersion: process.env.GIFT_CARD_ENCRYPTION_KEY_VERSION?.trim() || 'v1',
    codeHmac: createHmac('sha256', hmacKey).update(code, 'utf8').digest('hex'),
    codeLast4: Array.from(code).slice(-4).join(''),
  }
}

export function decryptGiftCardCode(payload: { ciphertext: Buffer | string; nonce: Buffer | string }): string {
  const key = keyFromEnv('GIFT_CARD_ENCRYPTION_KEY')
  const toBuffer = (value: Buffer | string) => {
    if (Buffer.isBuffer(value)) return value
    if (typeof value !== 'string' || !/^\\\\x(?:[0-9a-fA-F]{2})+$/.test(value)) throw new Error('Invalid encrypted gift-card payload.')
    return Buffer.from(value.slice(2), 'hex')
  }
  const ciphertext = toBuffer(payload.ciphertext)
  const nonce = toBuffer(payload.nonce)
  if (nonce.length !== NONCE_BYTES || ciphertext.length <= TAG_BYTES) throw new Error('Invalid encrypted gift-card payload.')
  const decipher = createDecipheriv(ALGORITHM, key, nonce)
  decipher.setAuthTag(ciphertext.subarray(-TAG_BYTES))
  return Buffer.concat([decipher.update(ciphertext.subarray(0, -TAG_BYTES)), decipher.final()]).toString('utf8')
}

export function verifyGiftCardCode(value: string, storedHmac: string): boolean {
  if (!/^[0-9a-f]{64}$/i.test(storedHmac)) return false
  const code = normalizeCode(value)
  const expected = Buffer.from(createHmac('sha256', keyFromEnv('GIFT_CARD_HMAC_SECRET')).update(code, 'utf8').digest('hex'), 'hex')
  const actual = Buffer.from(storedHmac, 'hex')
  return expected.length === actual.length && timingSafeEqual(expected, actual)
}
