import assert from 'node:assert/strict'
import test from 'node:test'
import {
  getFavoriteBookIds,
  isFavoriteBook,
  toggleFavoriteBook,
  type FavoriteBooks,
} from '../lib/favorites.ts'

test('favorite logic toggles a book and stores its favorite timestamp', () => {
  const initial: FavoriteBooks = {}
  const favorited = toggleFavoriteBook(initial, 'book-1', 100)

  assert.deepEqual(favorited, { 'book-1': 100 })
  assert.equal(isFavoriteBook(favorited, 'book-1'), true)
  assert.equal(isFavoriteBook(favorited, 'missing'), false)
  assert.deepEqual(toggleFavoriteBook(favorited, 'book-1', 200), {})
  assert.deepEqual(initial, {})
})

test('favorite logic ignores empty IDs and sorts by most recent timestamp', () => {
  const favorites: FavoriteBooks = {
    older: 100,
    newest: 300,
    middle: 200,
  }

  assert.strictEqual(toggleFavoriteBook(favorites, '   ', 400), favorites)
  assert.deepEqual(getFavoriteBookIds(favorites), ['newest', 'middle', 'older'])
})

test('favorite sorting is deterministic when timestamps are equal', () => {
  assert.deepEqual(
    getFavoriteBookIds({ zeta: 100, alpha: 100, middle: 100 }),
    ['alpha', 'middle', 'zeta'],
  )
})
