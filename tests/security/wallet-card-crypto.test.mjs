import test from 'node:test'
import assert from 'node:assert/strict'

import {
  decryptWalletCardCode,
  encryptWalletCardCode,
  hashWalletCardCode,
  verifyWalletCardCode,
} from '../../src/lib/security/wallet-card-crypto.ts'

const encryptionKey = '11'.repeat(32)
const hmacSecret = '22'.repeat(32)

test.before(() => {
  process.env.GIFT_CARD_ENCRYPTION_KEY = encryptionKey
  process.env.GIFT_CARD_HMAC_SECRET = hmacSecret
  process.env.GIFT_CARD_ENCRYPTION_KEY_VERSION = 'v1'
})

test('normalizes card codes consistently for encryption and HMAC', () => {
  const encrypted = encryptWalletCardCode(' abcd-1234 ')
  assert.equal(decryptWalletCardCode(encrypted), 'ABCD1234')
  assert.equal(hashWalletCardCode('abcd-1234'), hashWalletCardCode('ABCD1234'))
  assert.equal(verifyWalletCardCode('abcd-1234', hashWalletCardCode('ABCD1234')), true)
})

test('uses a fresh nonce for each encryption', () => {
  const first = encryptWalletCardCode('ABCD1234')
  const second = encryptWalletCardCode('ABCD1234')
  assert.notEqual(first.nonce, second.nonce)
  assert.notEqual(first.ciphertext, second.ciphertext)
})

test('rejects ciphertext or nonce tampering', () => {
  const encrypted = encryptWalletCardCode('ABCD1234')
  const bytes = Buffer.from(encrypted.ciphertext.slice(2), 'hex')
  bytes[0] ^= 1
  assert.throws(() => decryptWalletCardCode({
    ...encrypted,
    ciphertext: '\\x' + bytes.toString('hex'),
  }))

  const nonce = Buffer.from(encrypted.nonce.slice(2), 'hex')
  nonce[0] ^= 1
  assert.throws(() => decryptWalletCardCode({
    ...encrypted,
    nonce: '\\x' + nonce.toString('hex'),
  }))
})

test('fails closed for an unknown key version', () => {
  const encrypted = encryptWalletCardCode('ABCD1234')
  assert.throws(() => decryptWalletCardCode({ ...encrypted, keyVersion: 'v2' }))
})

test('rejects malformed codes and malformed HMAC values', () => {
  assert.throws(() => encryptWalletCardCode('short'))
  assert.throws(() => hashWalletCardCode('invalid-code!'))
  assert.equal(verifyWalletCardCode('ABCD1234', 'not-a-valid-hmac'), false)
})
