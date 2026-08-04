#!/usr/bin/env node

import { randomBytes, randomUUID, createHash } from 'node:crypto'
import { chmodSync, existsSync, lstatSync } from 'node:fs'
import { dirname, isAbsolute } from 'node:path'
import { backup } from 'node:sqlite'
import { openReadneoDatabase } from '../lib/private-api-schema.mjs'

const DEFAULT_DATABASE_PATH = '/var/lib/readneo/readneo.db'
const MIN_TTL = 60
const MAX_TTL = 86_400

function fail(message) {
  process.stderr.write(`readneo-admin: ${message}\n`)
  process.exit(1)
}

function option(args, name) {
  const index = args.indexOf(name)
  if (index === -1) return undefined
  const value = args[index + 1]
  if (!value || value.startsWith('--')) fail(`${name} requires a value`)
  return value
}

function hashToken(token) {
  return createHash('sha256').update(token, 'utf8').digest()
}

function generateToken(prefix) {
  return `${prefix}${randomBytes(32).toString('base64url')}`
}

function normalizeBaseUrl(value) {
  try {
    const url = new URL(value)
    if (url.protocol !== 'https:' && url.hostname !== 'localhost') throw new Error()
    return url.origin
  } catch {
    fail('--base-url must be an HTTPS origin')
  }
}

if (process.getuid?.() === 0) {
  fail('refusing to run as root; use sudo -u readneo')
}

const args = process.argv.slice(2)
const databasePath = option(args, '--database')
  ?? process.env.READNEO_DATABASE_PATH
  ?? DEFAULT_DATABASE_PATH
const command = args[0]
const subcommand = args[1]
const now = Math.floor(Date.now() / 1_000)

let database
try {
  database = openReadneoDatabase(databasePath)
} catch {
  fail('cannot open the readNeo database')
}

try {
  if (command === 'invite' && subcommand === 'create') {
    const label = option(args, '--label')?.trim()
    if (!label || label.length > 80) fail('--label must contain 1 to 80 characters')
    const ttl = Number(option(args, '--ttl') ?? 900)
    if (!Number.isInteger(ttl) || ttl < MIN_TTL || ttl > MAX_TTL) {
      fail('--ttl must be between 60 and 86400 seconds')
    }
    const baseUrl = normalizeBaseUrl(
      option(args, '--base-url') ?? process.env.READNEO_PUBLIC_URL ?? ''
    )
    const inviteToken = generateToken('rn_inv_')
    const expiresAt = now + ttl
    database.prepare(`
      INSERT INTO invites (id, label, token_hash, created_at, expires_at)
      VALUES (?, ?, ?, ?, ?)
    `).run(randomUUID(), label, hashToken(inviteToken), now, expiresAt)

    process.stdout.write('Invitation created. The secret is shown once.\n')
    process.stdout.write(`${baseUrl}/invite#${inviteToken}\n`)
    process.stdout.write(`Expires at: ${new Date(expiresAt * 1_000).toISOString()}\n`)
  } else if (command === 'clients' && subcommand === 'list') {
    const rows = database.prepare(`
      SELECT clients.id, clients.label, clients.created_at, clients.revoked_at,
             COUNT(tokens.id) AS token_count
      FROM clients
      LEFT JOIN tokens ON tokens.client_id = clients.id AND tokens.revoked_at IS NULL
      GROUP BY clients.id
      ORDER BY clients.created_at ASC
    `).all()
    process.stdout.write(`${JSON.stringify(rows, null, 2)}\n`)
  } else if (command === 'client' && subcommand === 'revoke') {
    const clientId = option(args, '--id')
    if (!clientId) fail('--id is required')
    const active = database.prepare(`
      SELECT id FROM clients WHERE id = ? AND revoked_at IS NULL
    `).get(clientId)
    if (!active) fail('active client not found')
    database.exec('BEGIN IMMEDIATE')
    try {
      database.prepare(`
        UPDATE clients SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL
      `).run(now, clientId)
      database.prepare(`
        UPDATE tokens SET revoked_at = ? WHERE client_id = ? AND revoked_at IS NULL
      `).run(now, clientId)
      database.exec('COMMIT')
    } catch (error) {
      database.exec('ROLLBACK')
      throw error
    }
    process.stdout.write(`Revoked client ${clientId}.\n`)
  } else if (command === 'tokens' && subcommand === 'list') {
    const clientId = option(args, '--client-id')
    if (!clientId) fail('--client-id is required')
    const rows = database.prepare(`
      SELECT id, token_prefix, created_at, revoked_at
      FROM tokens
      WHERE client_id = ?
      ORDER BY created_at ASC
    `).all(clientId)
    process.stdout.write(`${JSON.stringify(rows, null, 2)}\n`)
  } else if (command === 'token' && subcommand === 'create') {
    const clientId = option(args, '--client-id')
    if (!clientId) fail('--client-id is required')
    const client = database.prepare(`
      SELECT id FROM clients WHERE id = ? AND revoked_at IS NULL
    `).get(clientId)
    if (!client) fail('active client not found')
    const accessToken = generateToken('rn_live_')
    database.prepare(`
      INSERT INTO tokens (id, client_id, token_hash, token_prefix, created_at)
      VALUES (?, ?, ?, ?, ?)
    `).run(randomUUID(), clientId, hashToken(accessToken), accessToken.slice(0, 20), now)
    process.stdout.write('Bearer Token created. It is shown once.\n')
    process.stdout.write(`${accessToken}\n`)
  } else if (command === 'token' && subcommand === 'revoke') {
    const tokenId = option(args, '--id')
    if (!tokenId) fail('--id is required')
    const result = database.prepare(`
      UPDATE tokens SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL
    `).run(now, tokenId)
    if (Number(result.changes) !== 1) fail('active token not found')
    process.stdout.write(`Revoked token ${tokenId}.\n`)
  } else if (command === 'database' && subcommand === 'backup') {
    const output = option(args, '--output')
    if (!output || !isAbsolute(output)) fail('--output must be an absolute path')
    if (existsSync(output)) fail('backup output already exists')
    const parent = lstatSync(dirname(output))
    if (!parent.isDirectory() || parent.isSymbolicLink()) {
      fail('backup parent must be a real directory')
    }
    await backup(database, output)
    chmodSync(output, 0o600)
    process.stdout.write(`Database backup created at ${output}.\n`)
  } else {
    fail(`usage:
  readneo-admin invite create --label NAME --base-url URL [--ttl SECONDS]
  readneo-admin clients list
  readneo-admin client revoke --id CLIENT_ID
  readneo-admin tokens list --client-id CLIENT_ID
  readneo-admin token create --client-id CLIENT_ID
  readneo-admin token revoke --id TOKEN_ID
  readneo-admin database backup --output ABSOLUTE_PATH

All commands accept [--database ABSOLUTE_PATH].`)
  }
} finally {
  database.close()
}
