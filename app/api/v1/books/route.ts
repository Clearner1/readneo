import { NextRequest } from 'next/server'
import { API } from '@/lib/weread'
import { normalizeBooks } from '@/lib/private-api-normalize'
import {
  authenticatePrivateApiRequest,
  privateApiFailureResponse,
  privateApiJson,
  privateWereadFetch,
} from '@/lib/private-api-server'

export const runtime = 'nodejs'

export async function GET(request: NextRequest) {
  const auth = authenticatePrivateApiRequest(request)
  if (!auth.ok) return auth.response

  try {
    const data = await privateWereadFetch(auth.credential, API.SHELF_SYNC)
    return privateApiJson({ books: normalizeBooks(data) })
  } catch (error) {
    return privateApiFailureResponse(error)
  }
}
