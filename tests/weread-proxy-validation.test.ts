import assert from 'node:assert/strict'
import test from 'node:test'
import { validateWereadProxyRequest } from '../lib/weread-proxy-validation.ts'

const apiKey = 'wrk-valid-api-key-with-enough-entropy'

test('public WeRead proxy accepts known read-only calls with bounded flat params', () => {
  assert.deepEqual(validateWereadProxyRequest({
    apiKey,
    apiName: '/book/bookmarklist',
    bookId: '33091654',
  }), {
    apiKey,
    apiName: '/book/bookmarklist',
    params: { bookId: '33091654' },
  })
  assert.ok(validateWereadProxyRequest({
    apiKey,
    apiName: '/review/list/mine',
    bookid: '33091654',
    count: 200,
  }))
})

test('public WeRead proxy rejects unknown APIs, extra params and nested values', () => {
  assert.equal(validateWereadProxyRequest({ apiKey, apiName: '/dangerous/write' }), null)
  assert.equal(validateWereadProxyRequest({
    apiKey,
    apiName: '/shelf/sync',
    unexpected: true,
  }), null)
  assert.equal(validateWereadProxyRequest({
    apiKey,
    apiName: '/book/info',
    bookId: { nested: true },
  }), null)
})
