'use client'

import { Analytics } from '@vercel/analytics/next'
import { usePathname } from 'next/navigation'

export function ProductionAnalytics() {
  const pathname = usePathname()
  if (process.env.NODE_ENV !== 'production' || pathname === '/invite') return null
  return <Analytics />
}
