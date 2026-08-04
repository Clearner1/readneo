import { NextRequest, NextResponse } from 'next/server'
import { wereadFetch } from '@/lib/weread'
import { validateWereadProxyRequest } from '@/lib/weread-proxy-validation'

export const runtime = 'nodejs'

const MAX_REQUEST_BYTES = 16_384
const NO_STORE_HEADERS = { 'Cache-Control': 'no-store' }

function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: NO_STORE_HEADERS })
}

function originIsAllowed(request: NextRequest): boolean {
  const origin = request.headers.get('origin')
  if (!origin) return false
  try {
    const expectedOrigin = process.env.READNEO_PUBLIC_URL
      ? new URL(process.env.READNEO_PUBLIC_URL).origin
      : request.nextUrl.origin
    return origin === expectedOrigin
  } catch {
    return false
  }
}

export async function POST(request: NextRequest) {
  if (!originIsAllowed(request)) return json({ error: 'Forbidden' }, 403)
  if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) {
    return json({ error: 'Invalid request' }, 400)
  }

  try {
    const declaredLength = Number(request.headers.get('content-length') ?? 0)
    if (!Number.isFinite(declaredLength) || declaredLength > MAX_REQUEST_BYTES) {
      return json({ error: 'Invalid request' }, 400)
    }
    const rawBody = await request.text()
    if (Buffer.byteLength(rawBody, 'utf8') > MAX_REQUEST_BYTES) {
      return json({ error: 'Invalid request' }, 400)
    }
    const validated = validateWereadProxyRequest(JSON.parse(rawBody))
    if (!validated) return json({ error: 'Invalid request' }, 400)

    const data = await wereadFetch(validated.apiKey, validated.apiName, validated.params)

    return json(data)
  } catch {
    return json({ error: 'Upstream service unavailable' }, 502)
  }
}
