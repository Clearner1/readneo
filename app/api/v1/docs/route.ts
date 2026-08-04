import { NextRequest } from 'next/server'
import {
  authenticatePrivateApiRequest,
  privateApiDocsResponse,
  privateApiFailureResponse,
} from '@/lib/private-api-server'

export const runtime = 'nodejs'

export async function GET(request: NextRequest) {
  const auth = authenticatePrivateApiRequest(request)
  if (!auth.ok) return auth.response

  try {
    return privateApiDocsResponse()
  } catch (error) {
    return privateApiFailureResponse(error)
  }
}
