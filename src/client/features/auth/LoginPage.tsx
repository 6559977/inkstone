import { useRef, useState } from 'react'
import { ArrowLeft, KeyRound, Loader2, LockKeyhole, TriangleAlert, UserRound } from 'lucide-react'
import { LIMITS } from '@shared/constants'
import type { TotpLoginChallenge } from '@shared/types'
import { Logo } from '../../components/primitives'
import { Field, Input } from '../../components/form'
import { cn } from '../../lib/cn'
import { ApiError } from '../../lib/api'
import { t } from '../../lib/i18n'
import { initialLoginCredentials } from '../../lib/runtime'
import { useSession } from '../../store/session'

export function LoginPage() {
  const initialCredentials = initialLoginCredentials()
  const site = useSession((state) => state.site)
  const authError = useSession((state) => state.authError)
  const passwordLogin = useSession((state) => state.passwordLogin)
  const totpLogin = useSession((state) => state.totpLogin)
  const passwordRegister = useSession((state) => state.passwordRegister)
  const firstRun = Boolean(site && !site.initialized)
  const [mode, setMode] = useState<'login' | 'register'>(firstRun ? 'register' : 'login')
  const [username, setUsername] = useState(initialCredentials.username)
  const [password, setPassword] = useState(initialCredentials.password)
  const [confirmation, setConfirmation] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [challenge, setChallenge] = useState<TotpLoginChallenge | null>(null)
  const [verificationCode, setVerificationCode] = useState('')
  const [recoveryMode, setRecoveryMode] = useState(false)
  const busyRef = useRef(false)
  const registerMode = mode === 'register' || firstRun
  const showModeSwitch = !firstRun && site?.registrationOpen

  const submit = async () => {
    if (busyRef.current) return
    setError(null)
    if (challenge) {
      if (!verificationCode.trim()) {
        setError(recoveryMode ? t('auth.enter_recovery_code') : t('auth.enter_authenticator_code'))
        return
      }
      busyRef.current = true
      setBusy(true)
      try {
        await totpLogin(challenge.challengeToken, verificationCode)
      } catch (caught) {
        busyRef.current = false
        setBusy(false)
        if (caught instanceof ApiError && caught.code === 'two_factor_challenge_expired') {
          setChallenge(null)
          setVerificationCode('')
          setRecoveryMode(false)
        }
        setError(caught instanceof ApiError ? caught.message : t('auth.network_error_try_again'))
      }
      return
    }
    if (!username.trim() || !password) {
      setError(t("auth.enter_a_username_and_password"))
      return
    }
    if (registerMode && password !== confirmation) {
      setError(t("common.the_passwords_do_not_match"))
      return
    }

    busyRef.current = true
    setBusy(true)
    try {
      if (registerMode) await passwordRegister(username.trim(), password)
      else {
        const nextChallenge = await passwordLogin(username.trim(), password)
        if (nextChallenge) {
          setChallenge(nextChallenge)
          setPassword('')
          setConfirmation('')
          setVerificationCode('')
          setRecoveryMode(false)
          busyRef.current = false
          setBusy(false)
        }
      }
    } catch (caught) {
      busyRef.current = false
      setBusy(false)
      setError(caught instanceof ApiError ? caught.message : t("auth.network_error_try_again"))
    }
  }

  return (
    <main className="ink-login flex min-h-full items-center justify-center px-4 pt-[calc(32px+env(safe-area-inset-top))] pb-[calc(24px+env(safe-area-inset-bottom))]">
      <div className="ink-login-card anim-rise w-full max-w-[400px] rounded-[24px] border px-6 py-8 sm:px-9 sm:py-10">
        <div className="mb-6 flex flex-col items-center text-center">
          <Logo size={56} className="mb-3"/>
          <h1
            className="ink-wordmark text-[30px] text-[var(--text-primary)]"
          >
            {t("common.product_name")}
          </h1>
          {(challenge || firstRun) && (
            <p className="mt-2.5 text-[13px] leading-relaxed text-[var(--text-tertiary)]">
              {challenge
                ? t('auth.two_step_verification_description')
                : t('auth.create_the_owner_account_this_step_appears_only_once')}
            </p>
          )}
        </div>

        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault()
            void submit()
          }}
        >
          {challenge ? (
            <>
              <div className="mb-3 flex items-center gap-2 rounded-[var(--r-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2.5 text-[12px] text-[var(--text-secondary)]">
                <KeyRound size={14} className="shrink-0 text-[var(--accent)]" />
                <span className="min-w-0 truncate">@{username.trim()}</span>
              </div>
              <Input
                aria-label={recoveryMode ? t('auth.recovery_code') : t('auth.authenticator_code')}
                value={verificationCode}
                maxLength={recoveryMode ? 24 : 8}
                onChange={(event) => setVerificationCode(
                  recoveryMode
                    ? event.target.value.toUpperCase()
                    : event.target.value.replace(/\D/g, '').slice(0, 6),
                )}
                disabled={busy}
                placeholder={recoveryMode ? 'XXXX-XXXX-XXXX-XXXX' : '000000'}
                autoComplete={recoveryMode ? 'off' : 'one-time-code'}
                autoCapitalize={recoveryMode ? 'characters' : 'none'}
                inputMode={recoveryMode ? 'text' : 'numeric'}
                spellCheck={false}
                autoFocus
              />
            </>
          ) : (
            <>
              <Field label={t("common.username")}>
                <Input
                  leading={<UserRound size={15}/>}
                  value={username}
                  onChange={(event) => setUsername(event.target.value)}
                  disabled={busy}
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                />
              </Field>
              <Field label={t("common.password")}>
                <Input
                  leading={<LockKeyhole size={15}/>}
                  type="password"
                  value={password}
                  maxLength={LIMITS.passwordMaxLength}
                  onChange={(event) => setPassword(event.target.value)}
                  disabled={busy}
                  placeholder={registerMode ? t("auth.password_minimum_8_characters") : undefined}
                  autoComplete={registerMode ? 'new-password' : 'current-password'}
                />
              </Field>
            </>
          )}
          {!challenge && registerMode && (
            <Field label={t("auth.confirm_password")}>
              <Input
                type="password"
                value={confirmation}
                maxLength={LIMITS.passwordMaxLength}
                onChange={(event) => setConfirmation(event.target.value)}
                disabled={busy}
                placeholder={t("auth.confirm_password")}
                autoComplete="new-password"
              />
            </Field>
          )}
          <button
            type="submit"
            disabled={busy}
            className={cn(
              'ink-login-submit mt-5 flex h-12 w-full items-center justify-center gap-2.5 rounded-[var(--r-lg)]',
              'text-sm font-semibold text-white',
              'transition-[transform,opacity,background-color] duration-[var(--dur-fast)] ease-[var(--ease-out)]',
              'active:translate-y-px disabled:opacity-50',
            )}
          >
            {busy && <Loader2 size={16} className="animate-[ink-spin_.7s_linear_infinite]" />}
            {challenge
              ? t('auth.verify_and_sign_in')
              : registerMode
                ? (firstRun ? t("auth.create_owner_account") : t("auth.sign_up"))
                : t("auth.sign_in")}
          </button>
          {challenge && (
            <div className="flex items-center justify-between gap-3 pt-1">
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setChallenge(null)
                  setVerificationCode('')
                  setRecoveryMode(false)
                  setError(null)
                }}
                className="inline-flex items-center gap-1 text-[12px] text-[var(--text-tertiary)] transition-colors hover:text-[var(--accent)]"
              >
                <ArrowLeft size={12} />
                {t('auth.back_to_password')}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setRecoveryMode((value) => !value)
                  setVerificationCode('')
                  setError(null)
                }}
                className="text-[12px] text-[var(--text-tertiary)] transition-colors hover:text-[var(--accent)]"
              >
                {recoveryMode ? t('auth.use_authenticator_code') : t('auth.use_recovery_code')}
              </button>
            </div>
          )}
          {!challenge && showModeSwitch && (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setMode(registerMode ? 'login' : 'register')
                setError(null)
              }}
              className="mx-auto block text-[12px] text-[var(--text-tertiary)] transition-colors hover:text-[var(--accent)]"
            >
              {registerMode ? t("auth.already_have_an_account_sign_in") : t("auth.no_account_create_one")}
            </button>
          )}
        </form>

        {(error || authError) && (
          <div role="alert" className="anim-rise mt-4 flex items-start gap-2 rounded-[var(--r-md)] border border-[color-mix(in_oklab,var(--danger)_35%,transparent)] bg-[color-mix(in_oklab,var(--danger)_9%,transparent)] px-3 py-2.5">
            <TriangleAlert size={14} className="mt-[1px] shrink-0 text-[var(--danger)]" />
            <span className="text-[12px] leading-relaxed text-[var(--text-secondary)]">
              {error || authError}
            </span>
          </div>
        )}

      </div>
    </main>
  )
}
