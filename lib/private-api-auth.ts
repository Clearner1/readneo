import { createHash, timingSafeEqual } from 'node:crypto'

const MIN_TOKEN_LENGTH = 32
const MAX_TOKEN_LENGTH = 512

function digest(value: string): Buffer {
  return createHash('sha256').update(value).digest()
}

/** Compare a bearer header with the configured token without exposing token length. */
export function isPrivateApiTokenValid(
  authorization: string | null,
  expectedToken: string | undefined
): boolean {
  if (
    !expectedToken ||
    expectedToken.length < MIN_TOKEN_LENGTH ||
    expectedToken.length > MAX_TOKEN_LENGTH
  ) return false

  const match = authorization?.match(/^Bearer ([^\s]+)$/i)
  if (!match) return false
  if (match[1].length > MAX_TOKEN_LENGTH) return false

  const receivedDigest = digest(match[1])
  const expectedDigest = digest(expectedToken)
  return timingSafeEqual(receivedDigest, expectedDigest)
}
