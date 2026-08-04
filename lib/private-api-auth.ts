import { timingSafeEqual } from 'node:crypto'
import {
  bearerTokenFromHeader,
  hashToken,
  isValidBearerToken,
} from './private-api-crypto.ts'

/** Compare a bearer header with the configured token without exposing token length. */
export function isPrivateApiTokenValid(
  authorization: string | null,
  expectedToken: string | undefined
): boolean {
  const receivedToken = bearerTokenFromHeader(authorization)
  if (!receivedToken || !isValidBearerToken(expectedToken)) return false

  const receivedDigest = hashToken(receivedToken)
  const expectedDigest = hashToken(expectedToken)
  return timingSafeEqual(receivedDigest, expectedDigest)
}
