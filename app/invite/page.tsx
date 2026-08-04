import type { Metadata } from 'next'
import { InviteView } from '@/components/invite-view'

export const metadata: Metadata = {
  title: '接受 API 邀请',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
}

export default function InvitePage() {
  return <InviteView />
}
