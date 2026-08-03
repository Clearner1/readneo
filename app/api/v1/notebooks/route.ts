import { NextRequest } from 'next/server'
import { API } from '@/lib/weread'
import { normalizeNotebooks } from '@/lib/private-api-normalize'
import {
  privateApiFailureResponse,
  privateApiJson,
  privateWereadFetch,
  requirePrivateApiAuth,
} from '@/lib/private-api-server'

export const runtime = 'nodejs'

export async function GET(request: NextRequest) {
  const authError = requirePrivateApiAuth(request)
  if (authError) return authError

  try {
    const data = await privateWereadFetch(API.USER_NOTEBOOKS, { count: 200 })
    return privateApiJson(normalizeNotebooks(data))
  } catch (error) {
    return privateApiFailureResponse(error)
  }
}
