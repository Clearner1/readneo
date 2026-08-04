'use client'

import { FormEvent, useEffect, useState } from 'react'
import { Check, Copy, KeyRound, ShieldCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

export function InviteView() {
  const [inviteToken, setInviteToken] = useState('')
  const [wereadApiKey, setWereadApiKey] = useState('')
  const [accessToken, setAccessToken] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [copied, setCopied] = useState(false)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    const token = window.location.hash.startsWith('#')
      ? window.location.hash.slice(1)
      : ''
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`)
    setInviteToken(token)
    setReady(true)
  }, [])

  async function redeem(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!inviteToken || !wereadApiKey.trim()) return

    setLoading(true)
    setError('')
    try {
      const response = await fetch('/api/invitations/redeem', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          inviteToken,
          wereadApiKey: wereadApiKey.trim(),
        }),
      })
      const body = await response.json() as {
        accessToken?: string
        error?: { code?: string }
      }
      if (!response.ok || !body.accessToken) {
        throw new Error(body.error?.code ?? 'redeem_failed')
      }

      setAccessToken(body.accessToken)
      setInviteToken('')
      setWereadApiKey('')
    } catch (caught) {
      const code = caught instanceof Error ? caught.message : 'redeem_failed'
      setError(code === 'invalid_weread_key'
        ? '微信读书 API Key 验证失败，请检查后重试。'
        : code === 'invalid_invitation'
          ? '邀请已失效、过期或已经使用。'
          : '暂时无法完成绑定，请稍后重试。')
    } finally {
      setLoading(false)
    }
  }

  async function copyAccessToken() {
    await navigator.clipboard.writeText(accessToken)
    setCopied(true)
    window.setTimeout(() => setCopied(false), 2_000)
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-4 py-12">
      <div className="w-full max-w-lg rounded-2xl border border-border bg-card p-6 shadow-sm sm:p-8">
        <div className="mb-7 flex items-start gap-4">
          <div className="rounded-xl bg-primary/10 p-3 text-primary">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">创建你的 readNeo API Token</h1>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              输入你自己的微信读书 API Key。它会使用服务器主密钥加密保存，邀请链接只能成功使用一次。
            </p>
          </div>
        </div>

        {!ready ? (
          <p className="text-sm text-muted-foreground">正在读取邀请…</p>
        ) : accessToken ? (
          <div className="space-y-4">
            <div className="flex items-center gap-2 text-sm font-medium text-emerald-600">
              <Check className="h-4 w-4" />
              绑定成功
            </div>
            <p className="text-sm text-muted-foreground">
              这个 Bearer Token 只显示一次。请现在复制并保存到你的 AI 密钥管理器中。
            </p>
            <code className="block break-all rounded-xl border border-border bg-muted p-4 text-sm">
              {accessToken}
            </code>
            <Button type="button" className="w-full" onClick={copyAccessToken}>
              {copied ? <Check className="mr-2 h-4 w-4" /> : <Copy className="mr-2 h-4 w-4" />}
              {copied ? '已复制' : '复制 Bearer Token'}
            </Button>
          </div>
        ) : inviteToken ? (
          <form className="space-y-4" onSubmit={redeem}>
            <div className="relative">
              <KeyRound className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                type="password"
                value={wereadApiKey}
                onChange={(event) => setWereadApiKey(event.target.value)}
                placeholder="输入你的微信读书 API Key"
                autoComplete="off"
                spellCheck={false}
                className="h-12 pl-10"
              />
            </div>
            {error && <p className="text-sm text-destructive">{error}</p>}
            <Button className="h-12 w-full" disabled={loading || !wereadApiKey.trim()}>
              {loading ? '正在验证并创建…' : '验证并创建 Token'}
            </Button>
            <p className="text-xs leading-relaxed text-muted-foreground">
              邀请秘密只存在于当前页面的 URL fragment 中，载入后会立即从地址栏移除，不会发送到服务器 URL。
            </p>
          </form>
        ) : (
          <p className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">
            邀请链接缺少秘密。请让邀请人重新生成一条一次性链接。
          </p>
        )}
      </div>
    </main>
  )
}
