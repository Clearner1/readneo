import { NextRequest } from 'next/server'
import { API } from '@/lib/weread'
import { normalizeNotes } from '@/lib/private-api-normalize'
import { parseBookId } from '@/lib/private-api-validation'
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

  const bookId = parseBookId(request.nextUrl.searchParams)
  if (!bookId) return invalidQueryResponse()

  try {
    const [bookmarkData, reviewData] = await Promise.all([
      privateWereadFetch(API.BOOK_BOOKMARK_LIST, { bookId }),
      privateWereadFetch(API.REVIEW_LIST_MINE, { bookid: bookId, count: 200 }),
    ])
    return privateApiJson({ bookId, notes: normalizeNotes(bookId, bookmarkData, reviewData) })
  } catch (error) {
    return privateApiFailureResponse(error)
  }
}
