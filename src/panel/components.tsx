/** @jsxImportSource preact */
import type { ComponentChildren, JSX } from 'preact'
import { useEffect } from 'preact/hooks'
import type { Tone } from './state'

export function BrandMark(): JSX.Element {
  return (
    <svg class="brand-mark" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
      {/* 与应用图标同源的银月鲸弧、飞翼与中央个人锚点 */}
      <path
        d="M13.6 4.4 C7.7 4.4 4.2 8.9 4.8 14.3 C5.2 17.2 7.1 19.3 9.7 20.1 C7.8 18.2 7.2 15.2 8.0 12.1 C8.9 8.7 11.4 6.5 14.2 5.9 C14.9 5.7 14.8 4.4 13.6 4.4 Z"
        fill="currentColor"
        opacity="0.52"
      />
      <path
        d="M5.6 15.0 C7.5 18.9 12.2 20.6 16.4 18.6 C18.8 17.4 20.3 14.9 20.3 11.9 C20.3 10.6 19.4 10.0 18.4 10.6 L14.9 12.5 C14.5 12.7 14.4 13.2 14.7 13.6 C15.1 14.2 14.8 15.0 14.1 15.5 C11.7 17.0 8.1 16.8 5.6 15.0 Z"
        fill="currentColor"
        opacity="0.96"
      />
      <circle cx="12.2" cy="11.6" r="1.7" fill="currentColor" />
    </svg>
  )
}

export function Chevron(): JSX.Element {
  return (
    <svg class="select-chevron" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
      <path
        d="m4 6 4 4 4-4"
        fill="none"
        stroke="currentColor"
        stroke-width="1.6"
        stroke-linecap="round"
        stroke-linejoin="round"
      />
    </svg>
  )
}

export function StatusPill({
  tone,
  dot,
  children
}: {
  tone: Tone
  dot?: boolean
  children: ComponentChildren
}): JSX.Element {
  return (
    <span class={`pill pill-${tone}`}>
      {dot ? <span class="pill-dot" /> : null}
      {children}
    </span>
  )
}

export function Card({
  title,
  description,
  actions,
  className,
  children
}: {
  title?: ComponentChildren
  description?: ComponentChildren
  actions?: ComponentChildren
  className?: string
  children: ComponentChildren
}): JSX.Element {
  return (
    <section class={`card-section${className ? ` ${className}` : ''}`}>
      {title || description || actions ? (
        <header class="card-head">
          <div class="card-head-text">
            {title ? <h2 class="card-title">{title}</h2> : null}
            {description ? <p class="card-desc">{description}</p> : null}
          </div>
          {actions ? <div class="card-actions">{actions}</div> : null}
        </header>
      ) : null}
      <div class="card-surface">{children}</div>
    </section>
  )
}

export function Field({
  label,
  hint,
  htmlFor,
  children
}: {
  label: ComponentChildren
  hint?: ComponentChildren
  htmlFor?: string
  children: ComponentChildren
}): JSX.Element {
  return (
    <div class="field">
      <label class="field-label" for={htmlFor}>
        {label}
      </label>
      {children}
      {hint ? <p class="field-hint">{hint}</p> : null}
    </div>
  )
}

export function TogglePill({
  checked,
  onChange,
  disabled,
  ariaLabel,
  title,
  tone = 'primary'
}: {
  checked: boolean
  onChange: (checked: boolean) => void
  disabled?: boolean
  ariaLabel: string
  title?: string
  tone?: 'primary' | 'amber'
}): JSX.Element {
  return (
    <button
      type="button"
      class={`switch switch-${tone}`}
      role="switch"
      aria-checked={checked ? 'true' : 'false'}
      aria-label={ariaLabel}
      title={title}
      disabled={disabled}
      onClick={() => onChange(!checked)}
    >
      <span class="switch-thumb" />
    </button>
  )
}

export function Switch({
  checked,
  onChange,
  label,
  hint,
  disabled,
  tone = 'primary'
}: {
  checked: boolean
  onChange: (checked: boolean) => void
  label: ComponentChildren
  hint?: ComponentChildren
  disabled?: boolean
  tone?: 'primary' | 'amber'
}): JSX.Element {
  return (
    <label class={`switch-row ${disabled ? 'is-disabled' : ''}`}>
      <span class="switch-text">
        <span class="switch-label">{label}</span>
        {hint ? <span class="switch-hint">{hint}</span> : null}
      </span>
      <button
        type="button"
        class={`switch switch-${tone}`}
        role="switch"
        aria-checked={checked ? 'true' : 'false'}
        disabled={disabled}
        onClick={() => onChange(!checked)}
      >
        <span class="switch-thumb" />
      </button>
    </label>
  )
}

export function Alert({
  tone = 'danger',
  children
}: {
  tone?: 'danger' | 'warning' | 'info'
  children: ComponentChildren
}): JSX.Element {
  return (
    <div class={`alert alert-${tone}`} role="alert">
      {children}
    </div>
  )
}

export function Toast({
  text,
  tone,
  lifted
}: {
  text: string
  tone: 'success' | 'danger' | 'info'
  /** Sit above the floating save bar when it is visible. */
  lifted?: boolean
}): JSX.Element {
  return (
    <div class={`toast toast-${tone} ${lifted ? 'toast-lifted' : ''}`} role="status" aria-live="polite">
      {text}
    </div>
  )
}

export function Modal({
  title,
  children,
  confirmLabel,
  secondaryLabel,
  danger,
  busy,
  onConfirm,
  onSecondary,
  onCancel
}: {
  title: ComponentChildren
  children: ComponentChildren
  confirmLabel: ComponentChildren
  /** An optional middle choice, such as discarding a draft. */
  secondaryLabel?: ComponentChildren
  danger?: boolean
  busy?: boolean
  onConfirm: () => void
  onSecondary?: () => void
  onCancel: () => void
}): JSX.Element {
  useEffect(() => {
    if (busy) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.isComposing) onCancel()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [busy, onCancel])

  return (
    <div class="modal-backdrop" role="dialog" aria-modal="true" aria-label={String(title)}>
      <div class="modal">
        <h2 class="modal-title">{title}</h2>
        <div class="modal-body">{children}</div>
        <div class="modal-actions">
          <button type="button" class="btn" onClick={onCancel} disabled={busy}>
            取消
          </button>
          {secondaryLabel !== undefined ? (
            <button type="button" class="btn" onClick={onSecondary} disabled={busy}>
              {secondaryLabel}
            </button>
          ) : null}
          <button
            type="button"
            class={danger ? 'btn btn-danger' : 'btn btn-primary'}
            onClick={onConfirm}
            disabled={busy}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}

export function Skeleton({ width, height }: { width: string; height: string }): JSX.Element {
  return <div class="skeleton" style={{ width, height }} />
}

export function EmptyState({
  title,
  hint
}: {
  title: ComponentChildren
  hint?: ComponentChildren
}): JSX.Element {
  return (
    <div class="empty">
      <p class="empty-title">{title}</p>
      {hint ? <p class="empty-hint">{hint}</p> : null}
    </div>
  )
}
