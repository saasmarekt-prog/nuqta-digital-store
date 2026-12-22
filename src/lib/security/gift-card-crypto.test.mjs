import test from 'node:test'
import assert from 'node:assert/strict'

import {
  decryptGiftCardCode,
  encryptGiftCardCode,
  verifyGiftCardCode,
} from './gift-card-crypto-core.ts'

const encryptionKey = '0'.repeat(64)
const hmacSecret = '1'.repeat(64)

function configureKeys() {
  process.env.GIFT_CARD_ENCRYPTION_KEY = encryptionKey
  process.env.GIFT_CARD_HMAC_SECRET = hmacSecret
  process.env.GIFT_CARD_ENCRYPTION_KEY_VERSION = 'v1'
}

test('encrypts and decrypts a gift-card code', () => {
  configureKeys()
  const encrypted = encryptGiftCardCode('  NUQTA-1234-ABCD  ')

  assert.equal(encrypted.keyVersion, 'v1')
  assert.equal(encrypted.nonce.length, 12)
  assert.equal(decryptGiftCardCode(encrypted), 'NUQTA-1234-ABCD')
  assert.equal(encrypted.codeLast4, 'ABCD')
})

test('rejects a ciphertext whose authentication tag was modified', () => {
  configureKeys()
  const encrypted = encryptGiftCardCode('NUQTA-1234-ABCD')
  const tampered = Buffer.from(encrypted.ciphertext)
  tampered[tampered.length - 1] ^= 0x01

  assert.throws(
    () => decryptGiftCardCode({ ...encrypted, ciphertext: tampered }),
  )
})

test('rejects an unknown key version when no historical key is configured', () => {
  configureKeys()
  const encrypted = encryptGiftCardCode('NUQTA-1234-ABCD')

  assert.throws(
    () => decryptGiftCardCode({ ...encrypted, keyVersion: 'v2' }),
    /GIFT_CARD_ENCRYPTION_KEY_V2/,
  )
})

test('verifies normalized duplicate-detection HMAC values', () => {
  configureKeys()
  const encrypted = encryptGiftCardCode('  NUQTA-1234-ABCD  ')

  assert.equal(verifyGiftCardCode('NUQTA-1234-ABCD', encrypted.codeHmac), true)
  assert.equal(verifyGiftCardCode('NUQTA-1234-ABCE', encrypted.codeHmac), false)
  assert.equal(verifyGiftCardCode('NUQTA-1234-ABCD', 'not-a-valid-hmac'), false)
})
