import { NextRequest } from 'next/server'
import { API } from '@/lib/weread'
import { normalizeNotebooks } from '@/lib/private-api-normalize'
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
    const data = await privateWereadFetch(auth.credential, API.USER_NOTEBOOKS, { count: 200 })
    return privateApiJson(normalizeNotebooks(data))
  } catch (error) {
    return privateApiFailureResponse(error)
  }
}
