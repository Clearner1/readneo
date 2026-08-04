import { NextRequest } from 'next/server'
import {
  getMultiUserStore,
  privateApiErrorResponse,
  privateApiJson,
} from '@/lib/private-api-server'
import { validateApiKey } from '@/lib/weread'

export const runtime = 'nodejs'

const MAX_REQUEST_BYTES = 4_096

function requestOriginIsAllowed(request: NextRequest): boolean {
  const origin = request.headers.get('origin')
  if (!origin) return false

  try {
    const configuredOrigin = process.env.READNEO_PUBLIC_URL
      ? new URL(process.env.READNEO_PUBLIC_URL).origin
      : request.nextUrl.origin
    return origin === configuredOrigin
  } catch {
    return false
  }
}

export async function POST(request: NextRequest) {
  if (!requestOriginIsAllowed(request)) {
    return privateApiErrorResponse('forbidden', 'Forbidden', 403)
  }
  if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) {
    return privateApiErrorResponse('invalid_request', 'Invalid request', 400)
  }

  const declaredLength = Number(request.headers.get('content-length') ?? 0)
  if (!Number.isFinite(declaredLength) || declaredLength > MAX_REQUEST_BYTES) {
    return privateApiErrorResponse('invalid_request', 'Invalid request', 400)
  }

  let body: unknown
  try {
    const rawBody = await request.text()
    if (Buffer.byteLength(rawBody, 'utf8') > MAX_REQUEST_BYTES) {
      return privateApiErrorResponse('invalid_request', 'Invalid request', 400)
    }
    body = JSON.parse(rawBody)
  } catch {
    return privateApiErrorResponse('invalid_request', 'Invalid request', 400)
  }

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return privateApiErrorResponse('invalid_request', 'Invalid request', 400)
  }
  const values = body as Record<string, unknown>
  if (Object.keys(values).some((key) => key !== 'inviteToken' && key !== 'wereadApiKey')) {
    return privateApiErrorResponse('invalid_request', 'Invalid request', 400)
  }

  try {
    const result = await getMultiUserStore().redeemInvite(
      typeof values.inviteToken === 'string' ? values.inviteToken : '',
      typeof values.wereadApiKey === 'string' ? values.wereadApiKey.trim() : '',
      validateApiKey
    )

    if (!result.ok) {
      const code = result.reason === 'invalid_weread_key'
        ? 'invalid_weread_key'
        : 'invalid_invitation'
      const message = result.reason === 'invalid_weread_key'
        ? 'WeRead API Key validation failed'
        : 'Invitation is invalid or expired'
      return privateApiErrorResponse(code, message, 400)
    }

    return privateApiJson({
      tokenType: 'Bearer',
      accessToken: result.accessToken,
      message: 'Copy this token now. It will not be shown again.',
    }, 201)
  } catch {
    return privateApiErrorResponse('service_unavailable', 'Service unavailable', 503)
  }
}
