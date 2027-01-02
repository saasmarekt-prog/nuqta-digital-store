import assert from 'node:assert/strict'
import test from 'node:test'
import {
  decryptSupplierSecret,
  encryptSupplierSecret,
} from './supplier-secret-crypto'

const originalKey = process.env.GIFT_CARD_ENCRYPTION_KEY
const originalVersion = process.env.GIFT_CARD_ENCRYPTION_KEY_VERSION

function configureKey(hex = '11'.repeat(32), version = 'v1') {
  process.env.GIFT_CARD_ENCRYPTION_KEY = hex
  process.env.GIFT_CARD_ENCRYPTION_KEY_VERSION = version
}

test.before(() => configureKey())
test.after(() => {
  if (originalKey === undefined) delete process.env.GIFT_CARD_ENCRYPTION_KEY
  else process.env.GIFT_CARD_ENCRYPTION_KEY = originalKey
  if (originalVersion === undefined) delete process.env.GIFT_CARD_ENCRYPTION_KEY_VERSION
  else process.env.GIFT_CARD_ENCRYPTION_KEY_VERSION = originalVersion
})

test('encrypts and decrypts supplier response text', () => {
  const plaintext = JSON.stringify({ key: 'NUQTA-秘密-123', status: 'completed' })
  const encrypted = encryptSupplierSecret(plaintext)
  assert.notEqual(encrypted.ciphertext, plaintext)
  assert.match(encrypted.ciphertext, /^\\\\x[0-9a-f]+$/)
  assert.match(encrypted.nonce, /^\\\\x[0-9a-f]{24}$/)
  assert.equal(decryptSupplierSecret(encrypted), plaintext)
})

test('uses a fresh nonce for each encryption', () => {
  const first = encryptSupplierSecret('same secret')
  const second = encryptSupplierSecret('same secret')
  assert.notEqual(first.nonce, second.nonce)
  assert.notEqual(first.ciphertext, second.ciphertext)
})

test('rejects empty and oversized payloads', () => {
  assert.throws(() => encryptSupplierSecret(''))
  assert.throws(() => encryptSupplierSecret('x'.repeat(16385)))
})

test('rejects ciphertext tampering', () => {
  const encrypted = encryptSupplierSecret('supplier-code')
  const bytes = encrypted.ciphertext.slice(2)
  const replacement = bytes[0] === '0' ? '1' : '0'
  assert.throws(() => decryptSupplierSecret({ ...encrypted, ciphertext: '\\\\x' + replacement + bytes.slice(1) }))
})

test('rejects nonce tampering and malformed bytea', () => {
  const encrypted = encryptSupplierSecret('supplier-code')
  assert.throws(() => decryptSupplierSecret({ ...encrypted, nonce: '\\\\x' + '00'.repeat(12) }))
  assert.throws(() => decryptSupplierSecret({ ...encrypted, nonce: 'not-bytea' }))
})

test('rejects a different configured key version', () => {
  const encrypted = encryptSupplierSecret('supplier-code')
  configureKey('11'.repeat(32), 'v2')
  assert.throws(() => decryptSupplierSecret(encrypted), /Unsupported supplier encryption key version/)
})

test('rejects missing or malformed encryption keys', () => {
  delete process.env.GIFT_CARD_ENCRYPTION_KEY
  assert.throws(() => encryptSupplierSecret('supplier-code'), /GIFT_CARD_ENCRYPTION_KEY/)
  process.env.GIFT_CARD_ENCRYPTION_KEY = 'xyz'
  assert.throws(() => encryptSupplierSecret('supplier-code'), /GIFT_CARD_ENCRYPTION_KEY/)
})
