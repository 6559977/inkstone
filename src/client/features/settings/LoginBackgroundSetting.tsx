import { useRef, useState } from 'react'
import { Upload } from 'lucide-react'
import { LOGIN_BACKGROUND_MAX_BYTES } from '@shared/constants'
import { Button } from '../../components/primitives'
import { api } from '../../lib/api'
import { t } from '../../lib/i18n'

export function LoginBackgroundSetting() {
  const picker = useRef<HTMLInputElement>(null)
  const pending = useRef(false)
  const [busy, setBusy] = useState(false)
  const [revision, setRevision] = useState(0)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')

  async function change(image?: File) {
    if (pending.current) return
    setNotice('')
    setError('')
    if (image && image.size > LOGIN_BACKGROUND_MAX_BYTES) {
      setError(t('settings.login_background_too_large'))
      return
    }
    pending.current = true
    setBusy(true)
    try {
      if (image) await api.settings.uploadLoginBackground(image)
      else await api.settings.resetLoginBackground()
      setRevision(Date.now())
      setNotice(t('settings.login_background_saved'))
    } catch {
      setError(t('settings.login_background_failed'))
    } finally {
      pending.current = false
      setBusy(false)
    }
  }

  return (
    <section className="space-y-3">
      <div>
        <h3 className="text-sm font-semibold text-[var(--text-primary)]">{t('settings.login_background')}</h3>
        <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">{t('settings.login_background_hint')}</p>
      </div>
      <img
        src={`/api/login-background?v=${revision}`}
        alt=""
        className="aspect-[3/1] w-full rounded-[var(--r-md)] border border-[var(--border-subtle)] object-cover"
      />
      <input
        ref={picker}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        hidden
        onChange={(event) => {
          const image = event.currentTarget.files?.[0]
          event.currentTarget.value = ''
          if (image) void change(image)
        }}
      />
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" size="sm" icon={<Upload size={14}/>} disabled={busy} onClick={() => picker.current?.click()}>
          {t('settings.upload_login_background')}
        </Button>
        <Button variant="ghost" size="sm" disabled={busy} onClick={() => void change()}>
          {t('settings.restore_login_background')}
        </Button>
      </div>
      {notice && <p role="status" className="text-xs text-[var(--text-secondary)]">{notice}</p>}
      {error && <p role="alert" className="text-xs text-[var(--danger)]">{error}</p>}
    </section>
  )
}
