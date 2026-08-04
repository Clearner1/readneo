'use client'

import { useWeReadStore } from '@/lib/store'
import { Button } from '@/components/ui/button'
import { Star } from 'lucide-react'

export function FavoriteButton({
  bookId,
  showLabel = false,
  className,
}: {
  bookId: string
  showLabel?: boolean
  className?: string
}) {
  const normalizedBookId = bookId.trim()
  const isFavorite = useWeReadStore((state) =>
    normalizedBookId.length > 0 && state.isFavoriteBook(normalizedBookId),
  )
  const toggleFavorite = useWeReadStore((state) => state.toggleFavoriteBook)

  if (!normalizedBookId) return null

  const label = isFavorite ? '已收藏' : '收藏'
  const accessibleLabel = isFavorite ? '取消收藏这本书' : '收藏这本书'

  return (
    <Button
      type="button"
      variant={showLabel ? 'outline' : 'secondary'}
      size={showLabel ? 'sm' : 'icon-sm'}
      className={className}
      aria-label={accessibleLabel}
      aria-pressed={isFavorite}
      title={accessibleLabel}
      onClick={(event) => {
        event.preventDefault()
        event.stopPropagation()
        toggleFavorite(normalizedBookId)
      }}
    >
      <Star className={isFavorite ? 'fill-current' : ''} aria-hidden="true" />
      {showLabel && label}
    </Button>
  )
}
