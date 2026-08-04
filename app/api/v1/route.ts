import { NextRequest } from 'next/server'
import {
  authenticatePrivateApiRequest,
  privateApiFailureResponse,
  privateApiUsageResponse,
} from '@/lib/private-api-server'

export const runtime = 'nodejs'

export async function GET(request: NextRequest) {
  const auth = authenticatePrivateApiRequest(request)
  if (!auth.ok) return auth.response

  try {
    return privateApiUsageResponse()
  } catch (error) {
    return privateApiFailureResponse(error)
  }
}
