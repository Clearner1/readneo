import { NextRequest } from 'next/server'
import {
  privateApiFailureResponse,
  privateApiUsageResponse,
  requirePrivateApiAuth,
} from '@/lib/private-api-server'

export const runtime = 'nodejs'

export async function GET(request: NextRequest) {
  const authError = requirePrivateApiAuth(request)
  if (authError) return authError

  try {
    return privateApiUsageResponse()
  } catch (error) {
    return privateApiFailureResponse(error)
  }
}
