import { NextRequest } from 'next/server'
import { API } from '@/lib/weread'
import { normalizeNotes } from '@/lib/private-api-normalize'
import { parseBookId } from '@/lib/private-api-validation'
import {
  authenticatePrivateApiRequest,
  invalidQueryResponse,
  privateApiFailureResponse,
  privateApiJson,
  privateWereadFetch,
} from '@/lib/private-api-server'

export const runtime = 'nodejs'

export async function GET(request: NextRequest) {
  const auth = authenticatePrivateApiRequest(request)
  if (!auth.ok) return auth.response

  const bookId = parseBookId(request.nextUrl.searchParams)
  if (!bookId) return invalidQueryResponse()

  try {
    const [bookmarkData, reviewData] = await Promise.all([
      privateWereadFetch(auth.credential, API.BOOK_BOOKMARK_LIST, { bookId }),
      privateWereadFetch(auth.credential, API.REVIEW_LIST_MINE, { bookid: bookId, count: 200 }),
    ])
    return privateApiJson({ bookId, notes: normalizeNotes(bookId, bookmarkData, reviewData) })
  } catch (error) {
    return privateApiFailureResponse(error)
  }
}
