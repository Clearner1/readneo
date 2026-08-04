import { readFileSync } from 'node:fs'
import { join } from 'node:path'

export const PRIVATE_API_DOCS_HEADERS = {
  'Cache-Control': 'no-store',
  Vary: 'Authorization',
  'Content-Type': 'text/markdown; charset=utf-8',
} as const

const PRIVATE_API_DOCUMENTATION_PATH = join(process.cwd(), 'docs', 'private-api.md')

export const PRIVATE_API_USAGE = {
  name: 'readNeo private read API',
  version: 'v1',
  authentication: 'Authorization: Bearer <READNEO_ACCESS_TOKEN>',
  endpoints: [
    { method: 'GET', path: '/api/v1/docs', description: 'Read this API documentation as Markdown' },
    { method: 'GET', path: '/api/v1/books', description: 'Read the WeRead shelf' },
    { method: 'GET', path: '/api/v1/notebooks', description: 'Read notebook summaries' },
    { method: 'GET', path: '/api/v1/notes?bookId=<bookId>', description: 'Read highlights and personal thoughts for one book' },
    { method: 'GET', path: '/api/v1/stats?mode=overall|monthly|weekly&baseTime=<unix-seconds>', description: 'Read reading statistics' },
  ],
} as const

export function readPrivateApiDocumentation(): string {
  return readFileSync(PRIVATE_API_DOCUMENTATION_PATH, 'utf8')
}
