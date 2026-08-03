import { NextRequest } from 'next/server'
import { API } from '@/lib/weread'
import { normalizeStats } from '@/lib/private-api-normalize'
import { parseStatsParams } from '@/lib/private-api-validation'
import {
  invalidQueryResponse,
  privateApiFailureResponse,
  privateApiJson,
  privateWereadFetch,
  requirePrivateApiAuth,
} from '@/lib/private-api-server'

export const runtime = 'nodejs'

export async function GET(request: NextRequest) {
  const authError = requirePrivateApiAuth(request)
  if (authError) return authError

  const parsed = parseStatsParams(request.nextUrl.searchParams)
  if (!parsed) return invalidQueryResponse()

  try {
    const params: Record<string, unknown> = { mode: parsed.mode }
    if (parsed.baseTime !== undefined) params.baseTime = parsed.baseTime
    const data = await privateWereadFetch(API.READ_DATA_DETAIL, params)
    return privateApiJson(normalizeStats(data, parsed.mode, parsed.baseTime ?? null))
  } catch (error) {
    return privateApiFailureResponse(error)
  }
}
