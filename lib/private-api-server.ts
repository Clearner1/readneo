import { NextResponse } from 'next/server'
import { isPrivateApiTokenValid } from '@/lib/private-api-auth'
import { wereadFetch } from '@/lib/weread'

export class PrivateApiConfigurationError extends Error {
  constructor() {
    super('Private API server configuration is unavailable')
    this.name = 'PrivateApiConfigurationError'
  }
}

const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store',
  Vary: 'Authorization',
}

function errorResponse(code: string, message: string, status: number): NextResponse {
  return NextResponse.json({ error: { code, message } }, {
    status,
    headers: NO_STORE_HEADERS,
  })
}

export function privateApiJson(data: unknown, status = 200): NextResponse {
  return NextResponse.json(data, {
    status,
    headers: NO_STORE_HEADERS,
  })
}

export function requirePrivateApiAuth(request: Request): NextResponse | null {
  const authorized = isPrivateApiTokenValid(
    request.headers.get('authorization'),
    process.env.READNEO_API_TOKEN
  )
  if (authorized) return null

  const response = errorResponse('unauthorized', 'Unauthorized', 401)
  response.headers.set('WWW-Authenticate', 'Bearer')
  return response
}

export function invalidQueryResponse(): NextResponse {
  return errorResponse('invalid_query', 'Invalid query parameters', 400)
}

export function privateApiFailureResponse(error: unknown): NextResponse {
  if (error instanceof PrivateApiConfigurationError) {
    return errorResponse('service_unavailable', 'Service unavailable', 503)
  }
  return errorResponse('upstream_unavailable', 'Upstream service unavailable', 502)
}

export function privateApiUsageResponse(): NextResponse {
  return privateApiJson({
    name: 'readNeo private read API',
    version: 'v1',
    authentication: 'Authorization: Bearer <READNEO_API_TOKEN>',
    endpoints: [
      { method: 'GET', path: '/api/v1/books', description: 'Read the WeRead shelf' },
      { method: 'GET', path: '/api/v1/notebooks', description: 'Read notebook summaries' },
      { method: 'GET', path: '/api/v1/notes?bookId=<bookId>', description: 'Read highlights and personal thoughts for one book' },
      { method: 'GET', path: '/api/v1/stats?mode=overall|monthly|weekly&baseTime=<unix-seconds>', description: 'Read reading statistics' },
    ],
  })
}

export async function privateWereadFetch(
  apiName: string,
  params: Record<string, unknown> = {}
): Promise<Record<string, unknown>> {
  const apiKey = process.env.READNEO_WEREAD_API_KEY
  if (!apiKey) throw new PrivateApiConfigurationError()
  return wereadFetch(apiKey, apiName, params)
}
