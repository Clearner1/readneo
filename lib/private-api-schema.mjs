import { chmodSync, existsSync, lstatSync } from 'node:fs'
import { dirname, isAbsolute } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

export const READNEO_SCHEMA_VERSION = 1

export const READNEO_SCHEMA_SQL = `
  CREATE TABLE IF NOT EXISTS clients (
    id TEXT PRIMARY KEY,
    label TEXT NOT NULL CHECK(length(label) BETWEEN 1 AND 80),
    encrypted_weread_key BLOB NOT NULL,
    created_at INTEGER NOT NULL,
    revoked_at INTEGER
  ) STRICT;

  CREATE TABLE IF NOT EXISTS metadata (
    key TEXT PRIMARY KEY,
    value BLOB NOT NULL
  ) STRICT;

  CREATE TABLE IF NOT EXISTS tokens (
    id TEXT PRIMARY KEY,
    client_id TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
    token_hash BLOB NOT NULL UNIQUE CHECK(length(token_hash) = 32),
    token_prefix TEXT NOT NULL CHECK(length(token_prefix) BETWEEN 1 AND 24),
    created_at INTEGER NOT NULL,
    revoked_at INTEGER
  ) STRICT;

  CREATE INDEX IF NOT EXISTS tokens_client_id_idx ON tokens(client_id);

  CREATE TABLE IF NOT EXISTS invites (
    id TEXT PRIMARY KEY,
    label TEXT NOT NULL CHECK(length(label) BETWEEN 1 AND 80),
    token_hash BLOB NOT NULL UNIQUE CHECK(length(token_hash) = 32),
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    used_at INTEGER,
    client_id TEXT REFERENCES clients(id),
    CHECK(expires_at > created_at)
  ) STRICT;
`

function schemaVersion(database) {
  const row = database.prepare('PRAGMA user_version').get()
  return Number(row?.user_version ?? 0)
}

export function initializeReadneoDatabase(database) {
  const currentVersion = schemaVersion(database)
  if (currentVersion > READNEO_SCHEMA_VERSION) {
    throw new Error('readNeo database schema is newer than this application')
  }
  if (currentVersion === READNEO_SCHEMA_VERSION) return

  database.exec('BEGIN IMMEDIATE')
  try {
    database.exec(READNEO_SCHEMA_SQL)
    database.exec(`PRAGMA user_version = ${READNEO_SCHEMA_VERSION}`)
    database.exec('COMMIT')
  } catch (error) {
    database.exec('ROLLBACK')
    throw error
  }
}

export function openReadneoDatabase(databasePath) {
  if (databasePath !== ':memory:') {
    if (!isAbsolute(databasePath)) {
      throw new Error('READNEO_DATABASE_PATH must be absolute')
    }

    const parent = lstatSync(dirname(databasePath))
    if (!parent.isDirectory() || parent.isSymbolicLink()) {
      throw new Error('readNeo database parent must be a real directory')
    }

    if (existsSync(databasePath)) {
      const databaseFile = lstatSync(databasePath)
      if (!databaseFile.isFile() || databaseFile.isSymbolicLink()) {
        throw new Error('readNeo database path must be a regular file')
      }
    }
  }

  const database = new DatabaseSync(databasePath, {
    allowExtension: false,
    enableDoubleQuotedStringLiterals: false,
    enableForeignKeyConstraints: true,
    timeout: 2_000,
  })

  try {
    database.exec('PRAGMA foreign_keys = ON')
    database.exec('PRAGMA trusted_schema = OFF')
    database.exec('PRAGMA synchronous = FULL')
    initializeReadneoDatabase(database)
    if (databasePath !== ':memory:') chmodSync(databasePath, 0o600)
    return database
  } catch (error) {
    database.close()
    throw error
  }
}
