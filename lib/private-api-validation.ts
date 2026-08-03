export type StatsMode = 'overall' | 'monthly' | 'weekly'

const BOOK_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/
const MAX_BASE_TIME = 4_102_444_800

function getSingleParam(params: URLSearchParams, name: string): string | null {
  const values = params.getAll(name)
  if (values.length !== 1) return null
  return values[0]
}

function hasOnlyParams(params: URLSearchParams, allowed: ReadonlySet<string>): boolean {
  return [...params.keys()].every((name) => allowed.has(name))
}

export function parseBookId(params: URLSearchParams): string | null {
  if (!hasOnlyParams(params, new Set(['bookId']))) return null
  const value = getSingleParam(params, 'bookId')?.trim() || null
  return value && BOOK_ID_PATTERN.test(value) ? value : null
}

export type ParsedStatsParams = {
  mode: StatsMode
  baseTime?: number
}

export function parseStatsParams(params: URLSearchParams): ParsedStatsParams | null {
  if (!hasOnlyParams(params, new Set(['mode', 'baseTime']))) return null

  const mode = getSingleParam(params, 'mode')
  if (mode !== 'overall' && mode !== 'monthly' && mode !== 'weekly') return null

  const baseTimeValues = params.getAll('baseTime')
  if (baseTimeValues.length === 0) return { mode }
  if (baseTimeValues.length !== 1) return null

  const baseTimeValue = baseTimeValues[0]
  if (!/^\d{1,10}$/.test(baseTimeValue)) return null

  const baseTime = Number(baseTimeValue)
  if (!Number.isSafeInteger(baseTime) || baseTime < 0 || baseTime > MAX_BASE_TIME) {
    return null
  }

  return { mode, baseTime }
}
