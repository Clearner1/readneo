export type FavoriteBooks = Record<string, number>

function normalizeBookId(bookId: string): string {
  return bookId.trim()
}

export function isFavoriteBook(favorites: FavoriteBooks, bookId: string): boolean {
  const normalizedBookId = normalizeBookId(bookId)
  return normalizedBookId.length > 0 && Number.isFinite(favorites[normalizedBookId])
}

export function toggleFavoriteBook(
  favorites: FavoriteBooks,
  bookId: string,
  favoriteAt: number = Date.now(),
): FavoriteBooks {
  const normalizedBookId = normalizeBookId(bookId)
  if (!normalizedBookId) return favorites

  if (isFavoriteBook(favorites, normalizedBookId)) {
    const nextFavorites = { ...favorites }
    delete nextFavorites[normalizedBookId]
    return nextFavorites
  }

  return { ...favorites, [normalizedBookId]: favoriteAt }
}

export function getFavoriteBookIds(favorites: FavoriteBooks): string[] {
  return Object.entries(favorites)
    .filter(([, favoriteAt]) => Number.isFinite(favoriteAt))
    .sort(([firstBookId, firstFavoriteAt], [secondBookId, secondFavoriteAt]) => {
      return secondFavoriteAt - firstFavoriteAt || firstBookId.localeCompare(secondBookId)
    })
    .map(([bookId]) => bookId)
}
