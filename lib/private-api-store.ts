import { randomUUID } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import {
  decryptWereadApiKey,
  encryptWereadApiKey,
  generateAccessToken,
  generateInviteToken,
  hashToken,
  isValidBearerToken,
  isValidInviteToken,
  isValidWereadApiKey,
  tokenPrefix,
} from './private-api-crypto.ts'
import { openReadneoDatabase } from './private-api-schema.mjs'

export type PrivateApiCredential = {
  clientId: string
  wereadApiKey: string
}

export type CreateInviteResult = {
  inviteToken: string
  expiresAt: number
}

export type RedeemInviteResult =
  | { ok: true; accessToken: string; clientId: string }
  | { ok: false; reason: 'invalid_invitation' | 'invalid_weread_key' }

type StoreOptions = {
  databasePath: string
  masterKey: Buffer
  legacyApiToken?: string
  legacyWereadApiKey?: string
  now?: () => number
}

type TokenRow = {
  client_id: string
  encrypted_weread_key: Uint8Array
}

type InviteRow = {
  id: string
  label: string
  expires_at: number
  used_at: number | null
}

const MIN_INVITE_TTL_SECONDS = 60
const MAX_INVITE_TTL_SECONDS = 86_400
const MASTER_KEY_CHECK_ID = 'readneo-master-key-check'
const MASTER_KEY_CHECK_VALUE = 'readneo-master-key-check-v1'

class InviteConsumptionConflict extends Error {}

function normalizeLabel(label: string): string {
  const normalized = label.trim()
  if (!normalized || normalized.length > 80) {
    throw new Error('Invite label must contain 1 to 80 characters')
  }
  return normalized
}

export class PrivateApiStore {
  readonly database: DatabaseSync
  readonly masterKey: Buffer
  readonly now: () => number

  constructor(options: StoreOptions) {
    if (options.masterKey.length !== 32) throw new Error('Invalid master key length')
    this.masterKey = Buffer.from(options.masterKey)
    this.now = options.now ?? (() => Math.floor(Date.now() / 1_000))
    this.database = openReadneoDatabase(options.databasePath)

    try {
      this.verifyMasterKey()
      this.migrateLegacyOwner(options.legacyApiToken, options.legacyWereadApiKey)
    } catch (error) {
      this.database.close()
      throw error
    }
  }

  close(): void {
    this.database.close()
  }

  private transaction<T>(operation: () => T): T {
    this.database.exec('BEGIN IMMEDIATE')
    try {
      const result = operation()
      this.database.exec('COMMIT')
      return result
    } catch (error) {
      this.database.exec('ROLLBACK')
      throw error
    }
  }

  private verifyMasterKey(): void {
    const row = this.database.prepare(`
      SELECT value FROM metadata WHERE key = 'master_key_check'
    `).get() as { value: Uint8Array } | undefined

    if (row) {
      const value = decryptWereadApiKey(row.value, this.masterKey, MASTER_KEY_CHECK_ID)
      if (value !== MASTER_KEY_CHECK_VALUE) throw new Error('Master key verification failed')
      return
    }

    const existingClient = this.database.prepare(`
      SELECT id, encrypted_weread_key FROM clients ORDER BY created_at ASC LIMIT 1
    `).get() as { id: string; encrypted_weread_key: Uint8Array } | undefined
    if (existingClient) {
      decryptWereadApiKey(existingClient.encrypted_weread_key, this.masterKey, existingClient.id)
    }

    const encryptedCheck = encryptWereadApiKey(
      MASTER_KEY_CHECK_VALUE,
      this.masterKey,
      MASTER_KEY_CHECK_ID
    )
    this.database.prepare(`
      INSERT INTO metadata (key, value) VALUES ('master_key_check', ?)
    `).run(encryptedCheck)
  }

  private migrateLegacyOwner(apiToken: string | undefined, wereadApiKey: string | undefined): void {
    this.transaction(() => {
      const row = this.database.prepare('SELECT COUNT(*) AS count FROM clients').get() as { count: number | bigint }
      if (Number(row.count) > 0) return

      const hasApiToken = Boolean(apiToken)
      const hasWereadKey = Boolean(wereadApiKey)
      if (!hasApiToken && !hasWereadKey) return
      if (!isValidBearerToken(apiToken) || !isValidWereadApiKey(wereadApiKey)) {
        throw new Error('Legacy private API configuration is incomplete or invalid')
      }

      const createdAt = this.now()
      const clientId = randomUUID()
      const tokenId = randomUUID()
      const encryptedKey = encryptWereadApiKey(wereadApiKey, this.masterKey, clientId)

      this.database.prepare(`
        INSERT INTO clients (id, label, encrypted_weread_key, created_at)
        VALUES (?, ?, ?, ?)
      `).run(clientId, 'owner (migrated)', encryptedKey, createdAt)
      this.database.prepare(`
        INSERT INTO tokens (id, client_id, token_hash, token_prefix, created_at)
        VALUES (?, ?, ?, ?, ?)
      `).run(tokenId, clientId, hashToken(apiToken), tokenPrefix(apiToken), createdAt)
    })
  }

  authenticate(accessToken: string): PrivateApiCredential | null {
    if (!isValidBearerToken(accessToken)) return null
    const row = this.database.prepare(`
      SELECT tokens.client_id, clients.encrypted_weread_key
      FROM tokens
      JOIN clients ON clients.id = tokens.client_id
      WHERE tokens.token_hash = ?
        AND tokens.revoked_at IS NULL
        AND clients.revoked_at IS NULL
      LIMIT 1
    `).get(hashToken(accessToken)) as TokenRow | undefined

    if (!row) return null
    return {
      clientId: row.client_id,
      wereadApiKey: decryptWereadApiKey(row.encrypted_weread_key, this.masterKey, row.client_id),
    }
  }

  createInvite(label: string, ttlSeconds = 900): CreateInviteResult {
    const normalizedLabel = normalizeLabel(label)
    if (!Number.isInteger(ttlSeconds)
      || ttlSeconds < MIN_INVITE_TTL_SECONDS
      || ttlSeconds > MAX_INVITE_TTL_SECONDS) {
      throw new Error('Invite TTL must be between 60 and 86400 seconds')
    }

    const createdAt = this.now()
    const expiresAt = createdAt + ttlSeconds
    const inviteToken = generateInviteToken()
    this.database.prepare(`
      INSERT INTO invites (id, label, token_hash, created_at, expires_at)
      VALUES (?, ?, ?, ?, ?)
    `).run(randomUUID(), normalizedLabel, hashToken(inviteToken), createdAt, expiresAt)

    return { inviteToken, expiresAt }
  }

  async redeemInvite(
    inviteToken: string,
    wereadApiKey: string,
    validateWereadApiKey: (apiKey: string) => Promise<boolean>
  ): Promise<RedeemInviteResult> {
    if (!isValidInviteToken(inviteToken)) return { ok: false, reason: 'invalid_invitation' }
    if (!isValidWereadApiKey(wereadApiKey)) return { ok: false, reason: 'invalid_weread_key' }

    const inviteHash = hashToken(inviteToken)
    const initialNow = this.now()
    const invite = this.database.prepare(`
      SELECT id, label, expires_at, used_at
      FROM invites
      WHERE token_hash = ?
      LIMIT 1
    `).get(inviteHash) as InviteRow | undefined

    if (!invite || invite.used_at !== null || invite.expires_at <= initialNow) {
      return { ok: false, reason: 'invalid_invitation' }
    }
    if (!await validateWereadApiKey(wereadApiKey)) {
      return { ok: false, reason: 'invalid_weread_key' }
    }

    const consumedAt = this.now()
    const clientId = randomUUID()
    const tokenId = randomUUID()
    const accessToken = generateAccessToken()
    const encryptedKey = encryptWereadApiKey(wereadApiKey, this.masterKey, clientId)

    try {
      return this.transaction(() => {
        this.database.prepare(`
          INSERT INTO clients (id, label, encrypted_weread_key, created_at)
          VALUES (?, ?, ?, ?)
        `).run(clientId, invite.label, encryptedKey, consumedAt)
        this.database.prepare(`
          INSERT INTO tokens (id, client_id, token_hash, token_prefix, created_at)
          VALUES (?, ?, ?, ?, ?)
        `).run(tokenId, clientId, hashToken(accessToken), tokenPrefix(accessToken), consumedAt)

        const update = this.database.prepare(`
          UPDATE invites
          SET used_at = ?, client_id = ?
          WHERE id = ?
            AND used_at IS NULL
            AND expires_at > ?
        `).run(consumedAt, clientId, invite.id, consumedAt)
        if (Number(update.changes) !== 1) throw new InviteConsumptionConflict()

        return { ok: true, accessToken, clientId } as const
      })
    } catch (error) {
      if (error instanceof InviteConsumptionConflict) {
        return { ok: false, reason: 'invalid_invitation' }
      }
      throw error
    }
  }
}
