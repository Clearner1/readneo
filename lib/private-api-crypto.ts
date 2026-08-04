import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from 'node:crypto'

const ACCESS_TOKEN_PREFIX = 'rn_live_'
const INVITE_TOKEN_PREFIX = 'rn_inv_'
const TOKEN_BYTES = 32
const MIN_BEARER_LENGTH = 32
const MAX_BEARER_LENGTH = 512
const GCM_NONCE_BYTES = 12
const GCM_TAG_BYTES = 16
const ENCRYPTION_VERSION = 1
const MASTER_KEY_PATTERN = /^[0-9a-fA-F]{64}$/

export function generateAccessToken(): string {
  return `${ACCESS_TOKEN_PREFIX}${randomBytes(TOKEN_BYTES).toString('base64url')}`
}

export function generateInviteToken(): string {
  return `${INVITE_TOKEN_PREFIX}${randomBytes(TOKEN_BYTES).toString('base64url')}`
}

export function isValidInviteToken(token: unknown): token is string {
  return typeof token === 'string' && /^rn_inv_[A-Za-z0-9_-]{43}$/.test(token)
}

export function isValidBearerToken(token: unknown): token is string {
  return typeof token === 'string'
    && token.length >= MIN_BEARER_LENGTH
    && token.length <= MAX_BEARER_LENGTH
    && /^\S+$/.test(token)
}

export function bearerTokenFromHeader(authorization: string | null): string | null {
  const match = authorization?.match(/^Bearer ([^\s]+)$/i)
  return match && isValidBearerToken(match[1]) ? match[1] : null
}

export function hashToken(token: string): Buffer {
  return createHash('sha256').update(token, 'utf8').digest()
}

export function tokenPrefix(token: string): string {
  return token.slice(0, 20)
}

export function parseMasterKey(value: string | undefined): Buffer {
  if (!value || !MASTER_KEY_PATTERN.test(value)) {
    throw new Error('READNEO_MASTER_KEY must be exactly 32 bytes encoded as 64 hex characters')
  }
  return Buffer.from(value, 'hex')
}

export function isValidWereadApiKey(value: unknown): value is string {
  return typeof value === 'string'
    && value.length >= 16
    && value.length <= 1_024
    && /^\S+$/.test(value)
}

function encryptionAad(clientId: string): Buffer {
  return Buffer.from(`readneo:weread-key:v1:${clientId}`, 'utf8')
}

export function encryptWereadApiKey(apiKey: string, masterKey: Buffer, clientId: string): Buffer {
  if (masterKey.length !== 32) throw new Error('Invalid master key length')
  if (!isValidWereadApiKey(apiKey)) throw new Error('Invalid WeRead API key')

  const nonce = randomBytes(GCM_NONCE_BYTES)
  const cipher = createCipheriv('aes-256-gcm', masterKey, nonce)
  cipher.setAAD(encryptionAad(clientId))
  const ciphertext = Buffer.concat([cipher.update(apiKey, 'utf8'), cipher.final()])
  const tag = cipher.getAuthTag()

  return Buffer.concat([
    Buffer.from([ENCRYPTION_VERSION]),
    nonce,
    ciphertext,
    tag,
  ])
}

export function decryptWereadApiKey(payload: Uint8Array, masterKey: Buffer, clientId: string): string {
  const encrypted = Buffer.from(payload)
  const minimumLength = 1 + GCM_NONCE_BYTES + GCM_TAG_BYTES + 1
  if (masterKey.length !== 32 || encrypted.length < minimumLength) {
    throw new Error('Invalid encrypted WeRead API key')
  }
  if (encrypted[0] !== ENCRYPTION_VERSION) {
    throw new Error('Unsupported encrypted WeRead API key version')
  }

  const nonceStart = 1
  const ciphertextStart = nonceStart + GCM_NONCE_BYTES
  const tagStart = encrypted.length - GCM_TAG_BYTES
  const nonce = encrypted.subarray(nonceStart, ciphertextStart)
  const ciphertext = encrypted.subarray(ciphertextStart, tagStart)
  const tag = encrypted.subarray(tagStart)

  const decipher = createDecipheriv('aes-256-gcm', masterKey, nonce)
  decipher.setAAD(encryptionAad(clientId))
  decipher.setAuthTag(tag)
  const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8')
  if (!isValidWereadApiKey(plaintext)) throw new Error('Invalid decrypted WeRead API key')
  return plaintext
}
