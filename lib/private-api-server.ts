import { NextResponse } from 'next/server'
import { isPrivateApiTokenValid } from '@/lib/private-api-auth'
import { bearerTokenFromHeader, parseMasterKey } from '@/lib/private-api-crypto'
import {
  PRIVATE_API_DOCS_HEADERS,
  PRIVATE_API_USAGE,
  readPrivateApiDocumentation,
} from '@/lib/private-api-docs'
import { wereadFetch } from '@/lib/weread'
import {
  PrivateApiStore,
  type PrivateApiCredential,
} from '@/lib/private-api-store'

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

let multiUserStore: PrivateApiStore | undefined

export function privateApiErrorResponse(code: string, message: string, status: number): NextResponse {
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

export function privateApiDocsResponse(): NextResponse {
  let markdown: string
  try {
    markdown = readPrivateApiDocumentation()
  } catch {
    throw new PrivateApiConfigurationError()
  }

  return new NextResponse(markdown, {
    status: 200,
    headers: PRIVATE_API_DOCS_HEADERS,
  })
}

function unauthorizedResponse(): NextResponse {
  const response = privateApiErrorResponse('unauthorized', 'Unauthorized', 401)
  response.headers.set('WWW-Authenticate', 'Bearer')
  return response
}

function isMultiUserConfigurationRequested(): boolean {
  return process.env.READNEO_MASTER_KEY !== undefined
    || process.env.READNEO_DATABASE_PATH !== undefined
}

export function getMultiUserStore(): PrivateApiStore {
  if (!isMultiUserConfigurationRequested()) throw new PrivateApiConfigurationError()
  if (multiUserStore) return multiUserStore

  const databasePath = process.env.READNEO_DATABASE_PATH
  const masterKeyValue = process.env.READNEO_MASTER_KEY
  if (!databasePath || !masterKeyValue) throw new PrivateApiConfigurationError()

  try {
    multiUserStore = new PrivateApiStore({
      databasePath,
      masterKey: parseMasterKey(masterKeyValue),
      legacyApiToken: process.env.READNEO_API_TOKEN,
      legacyWereadApiKey: process.env.READNEO_WEREAD_API_KEY,
    })
    return multiUserStore
  } catch {
    throw new PrivateApiConfigurationError()
  }
}

export type PrivateApiAuthResult =
  | { ok: true; credential: PrivateApiCredential }
  | { ok: false; response: NextResponse }

export function authenticatePrivateApiRequest(request: Request): PrivateApiAuthResult {
  const authorization = request.headers.get('authorization')
  const accessToken = bearerTokenFromHeader(authorization)
  if (!accessToken) return { ok: false, response: unauthorizedResponse() }

  if (isMultiUserConfigurationRequested()) {
    try {
      const credential = getMultiUserStore().authenticate(accessToken)
      return credential
        ? { ok: true, credential }
        : { ok: false, response: unauthorizedResponse() }
    } catch {
      return {
        ok: false,
        response: privateApiErrorResponse('service_unavailable', 'Service unavailable', 503),
      }
    }
  }

  if (!isPrivateApiTokenValid(authorization, process.env.READNEO_API_TOKEN)) {
    return { ok: false, response: unauthorizedResponse() }
  }
  const wereadApiKey = process.env.READNEO_WEREAD_API_KEY
  if (!wereadApiKey) {
    return {
      ok: false,
      response: privateApiErrorResponse('service_unavailable', 'Service unavailable', 503),
    }
  }

  return {
    ok: true,
    credential: { clientId: 'legacy-owner', wereadApiKey },
  }
}

export function invalidQueryResponse(): NextResponse {
  return privateApiErrorResponse('invalid_query', 'Invalid query parameters', 400)
}

export function privateApiFailureResponse(error: unknown): NextResponse {
  if (error instanceof PrivateApiConfigurationError) {
    return privateApiErrorResponse('service_unavailable', 'Service unavailable', 503)
  }
  return privateApiErrorResponse('upstream_unavailable', 'Upstream service unavailable', 502)
}

export function privateApiUsageResponse(): NextResponse {
  return privateApiJson(PRIVATE_API_USAGE)
}

export async function privateWereadFetch(
  credential: PrivateApiCredential,
  apiName: string,
  params: Record<string, unknown> = {}
): Promise<Record<string, unknown>> {
  return wereadFetch(credential.wereadApiKey, apiName, params)
}
