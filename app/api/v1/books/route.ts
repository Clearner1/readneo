import { NextRequest } from 'next/server'
import { API } from '@/lib/weread'
import { normalizeBooks } from '@/lib/private-api-normalize'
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
    const data = await privateWereadFetch(API.SHELF_SYNC)
    return privateApiJson({ books: normalizeBooks(data) })
  } catch (error) {
    return privateApiFailureResponse(error)
  }
}
