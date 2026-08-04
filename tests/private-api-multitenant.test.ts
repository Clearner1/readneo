import assert from 'node:assert/strict'
import { readFileSync, rmSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import {
  decryptWereadApiKey,
  encryptWereadApiKey,
  generateAccessToken,
  hashToken,
} from '../lib/private-api-crypto.ts'
import { PrivateApiStore } from '../lib/private-api-store.ts'

const MASTER_KEY = Buffer.alloc(32, 7)
const WEREAD_KEY_A = 'wrk-user-a-secure-weread-api-key'
const WEREAD_KEY_B = 'wrk-user-b-secure-weread-api-key'

function createTestStore(t: test.TestContext, now = { value: 1_750_000_000 }) {
  const directory = mkdtempSync(join(tmpdir(), 'readneo-private-api-'))
  const databasePath = join(directory, 'readneo.db')
  const store = new PrivateApiStore({
    databasePath,
    masterKey: MASTER_KEY,
    now: () => now.value,
  })
  t.after(() => {
    store.close()
    rmSync(directory, { recursive: true, force: true })
  })
  return { store, databasePath, now }
}

test('AES-256-GCM decrypts the bound key and rejects tampering or another client', () => {
  const encrypted = encryptWereadApiKey(WEREAD_KEY_A, MASTER_KEY, 'client-a')
  assert.equal(decryptWereadApiKey(encrypted, MASTER_KEY, 'client-a'), WEREAD_KEY_A)

  const tampered = Buffer.from(encrypted)
  tampered[Math.floor(tampered.length / 2)] ^= 1
  assert.throws(() => decryptWereadApiKey(tampered, MASTER_KEY, 'client-a'))
  assert.throws(() => decryptWereadApiKey(encrypted, MASTER_KEY, 'client-b'))
})

test('tokens are isolated per client and plaintext credentials are not persisted', async (t) => {
  const { store, databasePath } = createTestStore(t)
  const inviteA = store.createInvite('User A')
  const inviteB = store.createInvite('User B')
  const resultA = await store.redeemInvite(inviteA.inviteToken, WEREAD_KEY_A, async () => true)
  const resultB = await store.redeemInvite(inviteB.inviteToken, WEREAD_KEY_B, async () => true)
  assert.equal(resultA.ok, true)
  assert.equal(resultB.ok, true)
  if (!resultA.ok || !resultB.ok) return

  assert.deepEqual(store.authenticate(resultA.accessToken), {
    clientId: resultA.clientId,
    wereadApiKey: WEREAD_KEY_A,
  })
  assert.deepEqual(store.authenticate(resultB.accessToken), {
    clientId: resultB.clientId,
    wereadApiKey: WEREAD_KEY_B,
  })
  assert.equal(store.authenticate(generateAccessToken()), null)

  const databaseBytes = readFileSync(databasePath)
  assert.equal(databaseBytes.includes(Buffer.from(resultA.accessToken)), false)
  assert.equal(databaseBytes.includes(Buffer.from(inviteA.inviteToken)), false)
  assert.equal(databaseBytes.includes(Buffer.from(WEREAD_KEY_A)), false)
  assert.equal(databaseBytes.includes(hashToken(resultA.accessToken)), true)
})

test('an invite can be consumed only once', async (t) => {
  const { store } = createTestStore(t)
  const invite = store.createInvite('Single use')
  const first = await store.redeemInvite(invite.inviteToken, WEREAD_KEY_A, async () => true)
  const second = await store.redeemInvite(invite.inviteToken, WEREAD_KEY_B, async () => true)
  assert.equal(first.ok, true)
  assert.deepEqual(second, { ok: false, reason: 'invalid_invitation' })
})

test('expired invites fail without validating the supplied WeRead key', async (t) => {
  const { store, now } = createTestStore(t)
  const invite = store.createInvite('Expires', 60)
  now.value += 61
  let validationCalls = 0
  const result = await store.redeemInvite(invite.inviteToken, WEREAD_KEY_A, async () => {
    validationCalls += 1
    return true
  })
  assert.deepEqual(result, { ok: false, reason: 'invalid_invitation' })
  assert.equal(validationCalls, 0)
})

test('a wrong WeRead key does not consume the invitation', async (t) => {
  const { store } = createTestStore(t)
  const invite = store.createInvite('Retry')
  const rejected = await store.redeemInvite(invite.inviteToken, WEREAD_KEY_A, async () => false)
  const accepted = await store.redeemInvite(invite.inviteToken, WEREAD_KEY_A, async () => true)
  assert.deepEqual(rejected, { ok: false, reason: 'invalid_weread_key' })
  assert.equal(accepted.ok, true)
})

test('concurrent redemption cannot produce two successful tokens', async (t) => {
  const { store } = createTestStore(t)
  const invite = store.createInvite('Concurrent')
  const validate = async () => {
    await Promise.resolve()
    return true
  }
  const results = await Promise.all([
    store.redeemInvite(invite.inviteToken, WEREAD_KEY_A, validate),
    store.redeemInvite(invite.inviteToken, WEREAD_KEY_B, validate),
  ])
  assert.equal(results.filter((result) => result.ok).length, 1)
  assert.equal(results.filter((result) => !result.ok).length, 1)
})

test('legacy owner migration imports once and never falls back after the database has clients', (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'readneo-legacy-api-'))
  const databasePath = join(directory, 'readneo.db')
  const legacyToken = 'legacy-owner-token-with-at-least-32-characters'
  const replacementToken = 'replacement-token-with-at-least-32-characters'

  const first = new PrivateApiStore({
    databasePath,
    masterKey: MASTER_KEY,
    legacyApiToken: legacyToken,
    legacyWereadApiKey: WEREAD_KEY_A,
  })
  assert.equal(first.authenticate(legacyToken)?.wereadApiKey, WEREAD_KEY_A)
  first.close()

  const reopened = new PrivateApiStore({
    databasePath,
    masterKey: MASTER_KEY,
    legacyApiToken: replacementToken,
    legacyWereadApiKey: WEREAD_KEY_B,
  })
  t.after(() => {
    reopened.close()
    rmSync(directory, { recursive: true, force: true })
  })
  assert.equal(reopened.authenticate(legacyToken)?.wereadApiKey, WEREAD_KEY_A)
  assert.equal(reopened.authenticate(replacementToken), null)
})

test('an incomplete legacy configuration fails closed on an empty multi-user database', () => {
  const directory = mkdtempSync(join(tmpdir(), 'readneo-partial-legacy-'))
  const databasePath = join(directory, 'readneo.db')
  assert.throws(() => new PrivateApiStore({
    databasePath,
    masterKey: MASTER_KEY,
    legacyApiToken: 'legacy-owner-token-with-at-least-32-characters',
  }))
  rmSync(directory, { recursive: true, force: true })
})

test('opening an existing database with the wrong master key fails closed', (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'readneo-wrong-master-'))
  const databasePath = join(directory, 'readneo.db')
  const first = new PrivateApiStore({ databasePath, masterKey: MASTER_KEY })
  first.close()

  assert.throws(() => new PrivateApiStore({
    databasePath,
    masterKey: Buffer.alloc(32, 8),
  }))
  t.after(() => rmSync(directory, { recursive: true, force: true }))
})
