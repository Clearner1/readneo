import {
  buildBookDeepLink,
  buildPositionDeepLink,
  buildReviewDeepLink,
} from './weread-deep-links.ts'

type JsonRecord = Record<string, unknown>

export type NormalizedBook = {
  bookId: string
  title: string | null
  author: string | null
  cover: string | null
  finished: boolean | null
  progress: number | null
  readingTime: number | null
  updateTime: number | null
  shelfType: 'book' | 'album'
  deepLink: string | null
}

export type NormalizedNotebook = {
  bookId: string
  title: string | null
  author: string | null
  cover: string | null
  noteCount: number
  reviewCount: number
  bookmarkCount: number
  readingProgress: number | null
  deepLink: string | null
}

export type NormalizedNote = {
  type: 'highlight' | 'thought'
  text: string
  abstract: string | null
  chapter: string | null
  chapterUid: string | null
  range: string | null
  reviewId: string | null
  userVid: string | null
  bookId: string
  deepLink: string | null
}

export type NormalizedStats = {
  mode: string
  baseTime: number | null
  totalReadTime: number
  readDays: number
  dayAverageReadTime: number
  compare: number | null
  readTimes: Record<string, number>
  readLongest: Array<{
    bookId: string | null
    title: string | null
    author: string | null
    cover: string | null
    readTime: number
    tags: string[]
  }>
  preferCategories: Array<{
    title: string | null
    value: number | null
    readingCount: number
    readingTime: number
  }>
  preferTimeWord: string | null
}

function asRecord(value: unknown): JsonRecord | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as JsonRecord
    : null
}

function firstValue(record: JsonRecord, keys: string[]): unknown {
  for (const key of keys) {
    if (record[key] !== undefined && record[key] !== null) return record[key]
  }
  return null
}

function asNonEmptyString(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const normalized = value.trim()
  return normalized || null
}

function asIdentifier(value: unknown): string | null {
  if (typeof value === 'number') {
    return Number.isSafeInteger(value) && value > 0 ? String(value) : null
  }
  return asNonEmptyString(value)
}

function asFiniteNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value !== 'string' || !value.trim()) return null

  const normalized = Number(value)
  return Number.isFinite(normalized) ? normalized : null
}

function asNonNegativeNumber(value: unknown): number {
  const number = asFiniteNumber(value)
  return number !== null && number >= 0 ? number : 0
}

function asBoolean(value: unknown): boolean | null {
  return typeof value === 'boolean' ? value : null
}

function asArray(data: unknown, keys: string[]): unknown[] {
  const record = asRecord(data)
  if (record) {
    for (const key of keys) {
      if (Array.isArray(record[key])) return record[key]
    }
  }
  return Array.isArray(data) ? data : []
}

function bookInfo(item: JsonRecord): JsonRecord {
  return asRecord(item.bookInfo) || asRecord(item.book) || item
}

function normalizeBook(item: unknown, shelfType: 'book' | 'album'): NormalizedBook | null {
  const record = asRecord(item)
  if (!record) return null

  const info = bookInfo(record)
  const bookId = asIdentifier(firstValue(info, ['bookId', 'id']) ?? firstValue(record, ['bookId', 'id', 'albumId']))
  if (!bookId) return null

  return {
    bookId,
    title: asNonEmptyString(firstValue(info, ['title', 'bookName', 'name'])),
    author: asNonEmptyString(firstValue(info, ['author', 'writer'])),
    cover: asNonEmptyString(firstValue(info, ['cover', 'coverUrl'])),
    finished: asBoolean(firstValue(info, ['finished', 'isFinished']) ?? firstValue(record, ['finished', 'isFinished'])),
    progress: asFiniteNumber(firstValue(record, ['progress', 'readingProgress']) ?? firstValue(info, ['progress', 'readingProgress'])),
    readingTime: asFiniteNumber(firstValue(record, ['readingTime', 'recordReadingTime'])),
    updateTime: asFiniteNumber(firstValue(record, ['updateTime', 'updatedTime'])),
    shelfType,
    deepLink: buildBookDeepLink(bookId),
  }
}

export function normalizeBooks(data: unknown): NormalizedBook[] {
  const books = asArray(data, Array.isArray(data) ? [] : ['books']).flatMap((item) => {
    const normalized = normalizeBook(item, 'book')
    return normalized ? [normalized] : []
  })
  const albums = Array.isArray(data) ? [] : asArray(data, ['albums']).flatMap((item) => {
    const normalized = normalizeBook(item, 'album')
    return normalized ? [normalized] : []
  })
  return [...books, ...albums]
}

function normalizeCount(value: unknown): number {
  return Math.max(0, Math.floor(asNonNegativeNumber(value)))
}

function normalizeNotebook(item: unknown): NormalizedNotebook | null {
  const record = asRecord(item)
  if (!record) return null

  const info = bookInfo(record)
  const bookId = asIdentifier(firstValue(record, ['bookId', 'id']) ?? firstValue(info, ['bookId', 'id']))
  if (!bookId) return null

  return {
    bookId,
    title: asNonEmptyString(firstValue(info, ['title', 'bookName', 'name'])),
    author: asNonEmptyString(firstValue(info, ['author', 'writer'])),
    cover: asNonEmptyString(firstValue(info, ['cover', 'coverUrl'])),
    noteCount: normalizeCount(firstValue(record, ['noteCount', 'notesCount'])),
    reviewCount: normalizeCount(firstValue(record, ['reviewCount', 'reviewsCount'])),
    bookmarkCount: normalizeCount(firstValue(record, ['bookmarkCount', 'bookmarksCount'])),
    readingProgress: asFiniteNumber(firstValue(record, ['readingProgress', 'progress']) ?? firstValue(info, ['readingProgress', 'progress'])),
    deepLink: buildBookDeepLink(bookId),
  }
}

export function normalizeNotebooks(data: unknown): {
  notebooks: NormalizedNotebook[]
  totals: {
    notes: number
    reviews: number
    bookmarks: number
    items: number
  }
} {
  const record = asRecord(data)
  const notebooks = asArray(data, ['books', 'notebooks']).flatMap((item) => {
    const normalized = normalizeNotebook(item)
    return normalized ? [normalized] : []
  })

  const notes = normalizeCount(record && firstValue(record, ['totalNoteCount', 'noteCount'])) || notebooks.reduce((sum, item) => sum + item.noteCount, 0)
  const reviews = normalizeCount(record && firstValue(record, ['totalReviewCount', 'reviewCount'])) || notebooks.reduce((sum, item) => sum + item.reviewCount, 0)
  const bookmarks = normalizeCount(record && firstValue(record, ['totalBookmarkCount', 'bookmarkCount'])) || notebooks.reduce((sum, item) => sum + item.bookmarkCount, 0)

  return {
    notebooks,
    totals: {
      notes,
      reviews,
      bookmarks,
      items: notes + reviews + bookmarks,
    },
  }
}

function unwrapReview(value: unknown): JsonRecord | null {
  const record = asRecord(value)
  if (!record) return null
  return asRecord(record.review) || record
}

function normalizeRange(value: unknown): string | null {
  let start: unknown
  let end: unknown

  if (typeof value === 'string') {
    const match = value.trim().match(/^(\d+)\s*-\s*(\d+)$/)
    if (!match) return null
    start = match[1]
    end = match[2]
  } else if (Array.isArray(value) && value.length === 2) {
    start = value[0]
    end = value[1]
  } else {
    return null
  }

  if (typeof start !== 'number' && typeof start !== 'string') return null
  if (typeof end !== 'number' && typeof end !== 'string') return null
  const startNumber = Number(start)
  const endNumber = Number(end)
  if (!Number.isSafeInteger(startNumber) || !Number.isSafeInteger(endNumber)) return null
  if (startNumber < 0 || endNumber < startNumber) return null
  return `${startNumber}-${endNumber}`
}

function chapterMapFromBookmarks(data: unknown): Map<string, string> {
  const record = asRecord(data)
  const chapters = asArray(record?.chapters, [])
  const result = new Map<string, string>()

  for (const item of chapters) {
    const chapter = asRecord(item)
    if (!chapter) continue
    const uid = asIdentifier(firstValue(chapter, ['chapterUid', 'chapterId', 'id']))
    const title = asNonEmptyString(firstValue(chapter, ['title', 'chapterName', 'name']))
    if (uid && title) result.set(uid, title)
  }

  return result
}

function normalizeNote(
  type: 'highlight' | 'thought',
  source: JsonRecord,
  bookId: string,
  chapterMap: Map<string, string>
): NormalizedNote | null {
  const record = type === 'thought' ? unwrapReview(source) : source
  if (!record) return null

  const text = asNonEmptyString(firstValue(record, type === 'highlight'
    ? ['markText', 'text', 'content']
    : ['content', 'text', 'reviewText']))
  const abstract = asNonEmptyString(firstValue(record, ['abstract', 'summary']))
  if (!text && (type === 'highlight' || !abstract)) return null

  const chapterUid = asIdentifier(firstValue(record, ['chapterUid', 'chapterId']))
  const range = normalizeRange(firstValue(record, ['range', 'position']))
  const reviewId = type === 'thought'
    ? asIdentifier(firstValue(record, ['reviewId', 'id']))
    : null
  const userVid = asIdentifier(firstValue(record, ['userVid', 'vid']))
  const chapter = asNonEmptyString(firstValue(record, ['chapterName', 'chapterTitle', 'chapter']))
    || (chapterUid ? chapterMap.get(chapterUid) || null : null)
  const deepLink = type === 'thought'
    ? buildReviewDeepLink(reviewId) || buildPositionDeepLink({ bookId, chapterUid, range, userVid })
    : buildPositionDeepLink({ bookId, chapterUid, range, userVid })

  return {
    type,
    text: text || '',
    abstract,
    chapter,
    chapterUid,
    range,
    reviewId,
    userVid,
    bookId,
    deepLink,
  }
}

export function normalizeNotes(
  bookId: string,
  bookmarkData: unknown,
  reviewData: unknown
): NormalizedNote[] {
  const chapterMap = chapterMapFromBookmarks(bookmarkData)
  const highlights = asArray(bookmarkData, ['updated', 'bookmarks'])
    .flatMap((item) => {
      const record = asRecord(item)
      const normalized = record ? normalizeNote('highlight', record, bookId, chapterMap) : null
      return normalized ? [normalized] : []
    })
  const thoughts = asArray(reviewData, ['reviews', 'items'])
    .flatMap((item) => {
      const record = asRecord(item)
      const normalized = record ? normalizeNote('thought', record, bookId, chapterMap) : null
      return normalized ? [normalized] : []
    })
  return [...highlights, ...thoughts]
}

function normalizeTags(value: unknown): string[] {
  return Array.isArray(value)
    ? value.map(asNonEmptyString).filter((tag): tag is string => Boolean(tag))
    : []
}

export function normalizeStats(
  data: unknown,
  mode: string,
  baseTime: number | null
): NormalizedStats {
  const record = asRecord(data) || {}
  const readTimes: Record<string, number> = {}
  const rawReadTimes = asRecord(record.readTimes)
  if (rawReadTimes) {
    for (const [timestamp, value] of Object.entries(rawReadTimes)) {
      const seconds = asFiniteNumber(value)
      if (/^\d+$/.test(timestamp) && seconds !== null && seconds >= 0) {
        readTimes[timestamp] = seconds
      }
    }
  }

  const readLongest = asArray(record.readLongest, []).flatMap((item) => {
    const entry = asRecord(item)
    if (!entry) return []
    const info = asRecord(entry.book) || asRecord(entry.albumInfo) || {}
    return [{
      bookId: asIdentifier(firstValue(info, ['bookId', 'id'])),
      title: asNonEmptyString(firstValue(info, ['title', 'bookName', 'name'])),
      author: asNonEmptyString(firstValue(info, ['author', 'writer'])),
      cover: asNonEmptyString(firstValue(info, ['cover', 'coverUrl'])),
      readTime: asNonNegativeNumber(entry.readTime),
      tags: normalizeTags(entry.tags),
    }]
  })

  const preferCategories = asArray(record.preferCategory, []).flatMap((item) => {
    const entry = asRecord(item)
    if (!entry) return []
    return [{
      title: asNonEmptyString(firstValue(entry, ['categoryTitle', 'title', 'name'])),
      value: asFiniteNumber(firstValue(entry, ['val', 'value'])),
      readingCount: normalizeCount(entry.readingCount),
      readingTime: asNonNegativeNumber(entry.readingTime),
    }]
  })

  return {
    mode,
    baseTime,
    totalReadTime: asNonNegativeNumber(record.totalReadTime),
    readDays: normalizeCount(record.readDays),
    dayAverageReadTime: asNonNegativeNumber(record.dayAverageReadTime),
    compare: asFiniteNumber(record.compare),
    readTimes,
    readLongest,
    preferCategories,
    preferTimeWord: asNonEmptyString(record.preferTimeWord),
  }
}
