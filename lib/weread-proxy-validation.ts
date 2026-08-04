import { API } from './weread.ts'

type JsonRecord = Record<string, unknown>

type ApiRule = {
  allowed: ReadonlySet<string>
  required?: ReadonlySet<string>
}

const noParams = { allowed: new Set<string>() }
const bookId = {
  allowed: new Set(['bookId']),
  required: new Set(['bookId']),
}

const API_RULES: Record<string, ApiRule> = {
  [API.SHELF_SYNC]: noParams,
  [API.BOOK_INFO]: bookId,
  [API.BOOK_GET_PROGRESS]: bookId,
  [API.BOOK_CHAPTER_INFO]: bookId,
  [API.BOOK_BOOKMARK_LIST]: bookId,
  [API.BOOK_BEST_BOOKMARKS]: bookId,
  [API.USER_NOTEBOOKS]: { allowed: new Set(['count']) },
  [API.READ_DATA_DETAIL]: {
    allowed: new Set(['mode', 'baseTime']),
    required: new Set(['mode']),
  },
  [API.STORE_SEARCH]: {
    allowed: new Set(['keyword', 'scope', 'maxIdx']),
    required: new Set(['keyword', 'scope']),
  },
  [API.REVIEW_LIST]: {
    allowed: new Set(['bookId', 'reviewListType', 'maxIdx', 'synckey']),
    required: new Set(['bookId', 'reviewListType']),
  },
  [API.REVIEW_LIST_MINE]: {
    allowed: new Set(['bookid', 'count']),
    required: new Set(['bookid']),
  },
  [API.BOOK_RECOMMEND]: { allowed: new Set(['count', 'maxIdx']) },
  [API.BOOK_SIMILAR]: bookId,
  [API.LIST_APIS]: noParams,
}

function isPlainObject(value: unknown): value is JsonRecord {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function isIdentifier(value: unknown): boolean {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value)
}

function isBoundedInteger(value: unknown, maximum = Number.MAX_SAFE_INTEGER): boolean {
  return typeof value === 'number'
    && Number.isSafeInteger(value)
    && value >= 0
    && value <= maximum
}

function validateKnownParameter(name: string, value: unknown): boolean {
  if (name === 'bookId' || name === 'bookid') return isIdentifier(value)
  if (name === 'keyword') return typeof value === 'string' && value.trim().length >= 1 && value.length <= 200
  if (name === 'mode') return value === 'overall' || value === 'monthly' || value === 'weekly'
  if (name === 'baseTime') return isBoundedInteger(value, 4_102_444_800)
  if (name === 'count') return isBoundedInteger(value, 200) && value !== 0
  if (name === 'scope') return isBoundedInteger(value, 100)
  if (name === 'reviewListType') return isBoundedInteger(value, 20)
  if (name === 'maxIdx' || name === 'synckey') return isBoundedInteger(value)
  return false
}

export type ValidatedWereadProxyRequest = {
  apiKey: string
  apiName: string
  params: JsonRecord
}

export function validateWereadProxyRequest(value: unknown): ValidatedWereadProxyRequest | null {
  if (!isPlainObject(value)) return null
  const { apiKey, apiName, ...params } = value
  if (typeof apiKey !== 'string'
    || apiKey.length < 16
    || apiKey.length > 1_024
    || !/^\S+$/.test(apiKey)) return null
  if (typeof apiName !== 'string') return null

  const rule = API_RULES[apiName]
  if (!rule) return null
  const keys = Object.keys(params)
  if (keys.length > 8 || keys.some((key) => !rule.allowed.has(key))) return null
  if (rule.required && [...rule.required].some((key) => !(key in params))) return null
  if (keys.some((key) => !validateKnownParameter(key, params[key]))) return null

  return { apiKey, apiName, params }
}
