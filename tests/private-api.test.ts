import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { isPrivateApiTokenValid } from '../lib/private-api-auth.ts'
import {
  PRIVATE_API_DOCS_HEADERS,
  PRIVATE_API_USAGE,
  readPrivateApiDocumentation,
} from '../lib/private-api-docs.ts'
import { normalizeNotes } from '../lib/private-api-normalize.ts'
import { parseBookId, parseStatsParams } from '../lib/private-api-validation.ts'
import {
  buildPositionDeepLink,
  buildReviewDeepLink,
} from '../lib/weread-deep-links.ts'

test('private API token validation fails closed and accepts the exact bearer token', () => {
  const token = 'a-secure-readneo-token-with-32-chars'
  assert.equal(isPrivateApiTokenValid(null, undefined), false)
  assert.equal(isPrivateApiTokenValid('Bearer secret-token', 'secret-token'), false)
  assert.equal(isPrivateApiTokenValid('Bearer wrong', token), false)
  assert.equal(isPrivateApiTokenValid(`Bearer ${token}`, token), true)
  assert.equal(isPrivateApiTokenValid(`Basic ${token}`, token), false)
})

test('private API query validation bounds book IDs and stats timestamps', () => {
  assert.equal(parseBookId(new URLSearchParams('bookId=123')), '123')
  assert.equal(parseBookId(new URLSearchParams('bookId=bad%2Fid')), null)
  assert.equal(parseBookId(new URLSearchParams('bookId=123&bookId=456')), null)
  assert.deepEqual(parseStatsParams(new URLSearchParams('mode=weekly&baseTime=1700000000')), {
    mode: 'weekly',
    baseTime: 1700000000,
  })
  assert.deepEqual(parseStatsParams(new URLSearchParams('mode=overall')), { mode: 'overall' })
  assert.equal(parseStatsParams(new URLSearchParams('mode=yearly')), null)
  assert.equal(parseStatsParams(new URLSearchParams('mode=monthly&baseTime=9999999999')), null)
  assert.equal(parseStatsParams(new URLSearchParams('mode=monthly&baseTime=1&baseTime=2')), null)
  assert.equal(parseStatsParams(new URLSearchParams('mode=monthly&extra=value')), null)
})

test('notes are merged, normalized, and linked to reviews or positions', () => {
  const notes = normalizeNotes(
    '123',
    {
      chapters: [{ chapterUid: 7, title: '第一章' }],
      updated: [{ markText: '划线内容', chapterUid: 7, range: [10, 20], userVid: 88 }],
    },
    {
      reviews: [
        { review: { reviewId: 99, content: '我的想法', chapterUid: 7 } },
        { content: '没有 reviewId 的想法', chapterUid: 7, range: '30-40' },
      ],
    }
  )

  assert.equal(notes.length, 3)
  assert.deepEqual(notes[0], {
    type: 'highlight',
    text: '划线内容',
    abstract: null,
    chapter: '第一章',
    chapterUid: '7',
    range: '10-20',
    reviewId: null,
    userVid: '88',
    bookId: '123',
    deepLink: 'weread://bestbookmark?bookId=123&chapterUid=7&rangeStart=10&rangeEnd=20&userVid=88',
  })
  assert.equal(notes[1].deepLink, buildReviewDeepLink('99'))
  assert.equal(notes[2].deepLink, buildPositionDeepLink({ bookId: '123', chapterUid: '7', range: '30-40' }))
})

test('deep links return null when required position data is invalid', () => {
  assert.equal(buildPositionDeepLink({ bookId: '123', chapterUid: '0', range: '1-2' }), null)
  assert.equal(buildPositionDeepLink({ bookId: '123', chapterUid: '7', range: '2-1' }), null)
  assert.equal(buildReviewDeepLink(null), null)
})

test('private API docs response serves the single source Markdown with safe headers', () => {
  const expected = readFileSync(join(process.cwd(), 'docs', 'private-api.md'), 'utf8')

  assert.equal(readPrivateApiDocumentation(), expected)
  assert.deepEqual(PRIVATE_API_DOCS_HEADERS, {
    'Cache-Control': 'no-store',
    Vary: 'Authorization',
    'Content-Type': 'text/markdown; charset=utf-8',
  })
  assert.match(expected, /GET \| `\/api\/v1\/docs` \|/)
})

test('private API root discovery stays aligned with the Markdown endpoint list', () => {
  const documentation = readPrivateApiDocumentation()

  assert.ok(PRIVATE_API_USAGE.endpoints.some((endpoint) => (
    endpoint.method === 'GET' && endpoint.path === '/api/v1/docs'
  )))
  for (const endpoint of PRIVATE_API_USAGE.endpoints) {
    assert.ok(documentation.includes(endpoint.path.split('?')[0]), endpoint.path)
  }
})
