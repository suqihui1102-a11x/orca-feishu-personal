/** @jsxImportSource preact */
import { useState } from 'preact/hooks'
import type { JSX } from 'preact'
import type { BotView, ConfigView, LastRefused, StatusView } from '../protocol'
import { Alert, BrandMark } from './components'
import {
  CONNECTION_LABEL,
  DOMAIN_LABEL,
  dirtyPersonalFields,
  dirtyTextKeys,
  type AutoSavePatch,
  type DraftConfig
} from './state'
import { AccessTab } from './tabs/access'
import { ApplicationTab } from './tabs/application'
import { ConnectionTab } from './tabs/connection'
import { PersonalTab } from './tabs/personal'

export type SettingsTab = 'connect' | 'access' | 'personal' | 'app'

export interface SettingsProps {
  config: ConfigView
  status: StatusView | null
  draft: DraftConfig
  /** Text-only edit: does not save until the user asks. */
  onDraftChange: (patch: Partial<DraftConfig>) => void
  /** Discrete control edit: updates the UI and saves immediately. */
  onAutoSave: (patch: AutoSavePatch) => void
  /** Per-bot delta toggle for meeting exclusions so concurrent panels merge safely. */
  onToggleMeetingExcluded: (botName: string, excluded: boolean) => void
  textDirty: boolean
  bots: BotView[]
  botsError: string | null
  botsLoading: boolean
  tab: SettingsTab
  onTab: (tab: SettingsTab) => void
  busy: boolean
  authMethod: string
  error: string | null
  onConnect: () => void
  onDisconnect: () => void
  onRefreshBots: () => void
  onReauthorize: () => void
  onManualSetup: () => void
  onClearSecret: () => void
  onAllowRefused: (refused: LastRefused) => Promise<boolean>
}

const POLLER_LABEL = {
  running: '运行中',
  error: '异常',
  off: '已关闭'
} as const

export function Settings(props: SettingsProps): JSX.Element {
  const { config, status, draft, textDirty, busy } = props
  const [showDetails, setShowDetails] = useState(false)
  const state = status?.state ?? 'disconnected'
  const pollerState = status?.pollerState ?? 'off'
  const showPoller = config.personalSelfAtEnabled || pollerState !== 'off'
  const connected = state === 'connected' || state === 'connecting'
  const missingCredentials = !config.appId.trim() || !config.hasSecret
  // 摘要展示已保存生效的授权规模，避免未保存草稿误导实际运行状态。
  const savedDmCount = config.dmAllowlist.length
  const savedGroupCount = config.groupAllowlist.length
  const savedGroupSenderCount = config.groupSenderAllowlist.length
  const accessDirty = dirtyTextKeys(draft, config).length > 0
  const personalDirty = Object.keys(dirtyPersonalFields(draft, config)).length > 0
  const badgeTone =
    state === 'error' || pollerState === 'error'
      ? 'is-danger'
      : state === 'connected'
        ? 'is-online'
        : state === 'connecting'
          ? 'is-connecting'
          : 'is-idle'

  return (
    <div class="stack">
      <section class="status-hero">
        <div class="status-hero-top">
          <div class="status-hero-ident">
            <span class={`status-avatar ${badgeTone}`} aria-hidden="true">
              <BrandMark />
            </span>
            <div class="status-hero-text">
              <div class="status-hero-title-row">
                <span class="status-hero-title">飞书个人桥接</span>
                {textDirty ? <span class="badge badge-warn">未保存</span> : null}
              </div>
              <div class="status-hero-sub">
                <span>机器人{CONNECTION_LABEL[state]}</span>
                {showPoller ? (
                  <>
                    <span class="meta-sep">·</span>
                    <span>个人自 @ {POLLER_LABEL[pollerState]}</span>
                  </>
                ) : null}
              </div>
            </div>
          </div>

          <div class="hero-actions">
            <button
              type="button"
              class={`btn btn-sm ${connected ? 'btn-soft-neutral' : 'btn-primary'}`}
              disabled={busy || missingCredentials}
              title={missingCredentials ? '先填写 App ID 并保存 App Secret' : undefined}
              onClick={props.onConnect}
            >
              {connected ? '重连' : '连接'}
            </button>
            {connected ? (
              <button
                type="button"
                class="btn btn-sm btn-soft-neutral"
                disabled={busy}
                onClick={props.onDisconnect}
              >
                断开
              </button>
            ) : null}
          </div>
        </div>

        <div class="status-meta-bar">
          <span class="status-meta-summary">
            <span>主 Bot <strong>{draft.botName || '未选择'}</strong></span>
            <span class="meta-sep">·</span>
            <span>私聊 {savedDmCount} 人</span>
            <span class="meta-sep">·</span>
            <span>{config.groupsEnabled ? `群聊 ${savedGroupCount} 群` : '群聊已关闭'}</span>
          </span>
          <button
            type="button"
            class="link-btn"
            aria-expanded={showDetails}
            onClick={() => setShowDetails((v) => !v)}
          >
            {showDetails ? '收起' : '详情'}
          </button>
        </div>

        {showDetails ? (
          <div class="summary">
            <span class="summary-item">
              <span class="summary-key">应用 ID</span>
              <span class="summary-value mono">{config.appId || draft.appId || '未配置'}</span>
            </span>
            <span class="summary-item">
              <span class="summary-key">开放平台</span>
              <span class="summary-value">{DOMAIN_LABEL[config.domain]}</span>
            </span>
            <span class="summary-item">
              <span class="summary-key">群发送者白名单</span>
              <span class="summary-value">{savedGroupSenderCount} 人</span>
            </span>
          </div>
        ) : null}

        {missingCredentials ? (
          <p class="field-hint">
            {config.appId.trim() ? 'App Secret 未保存。' : 'App ID 未保存。'}
            Bot 功能需补全凭据；个人自 @ 可独立运行。
          </p>
        ) : null}
        {status?.error ? <Alert>最近错误：{status.error}</Alert> : null}
        {props.error ? <Alert>{props.error}</Alert> : null}
      </section>

      <nav class="tabs" role="tablist" aria-label="设置">
        {(
          [
            ['connect', '连接', false],
            ['access', '访问控制', accessDirty],
            ['personal', '个人自 @', personalDirty],
            ['app', '应用', false]
          ] as [SettingsTab, string, boolean][]
        ).map(([id, label, isDirty]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={props.tab === id}
            aria-label={isDirty ? `${label}（未保存）` : undefined}
            class={`tab ${props.tab === id ? 'is-active' : ''}`}
            onClick={() => props.onTab(id)}
          >
            {label}
            {isDirty ? <span class="tab-dot" aria-hidden="true" /> : null}
          </button>
        ))}
      </nav>

      {props.tab === 'connect' ? (
        <ConnectionTab
          draft={draft}
          bots={props.bots}
          botsError={props.botsError}
          botsLoading={props.botsLoading}
          busy={busy}
          onDraftChange={props.onDraftChange}
          onAutoSave={props.onAutoSave}
          onToggleMeetingExcluded={props.onToggleMeetingExcluded}
          onRefreshBots={props.onRefreshBots}
        />
      ) : null}
      {props.tab === 'access' ? (
        <AccessTab
          config={config}
          status={status}
          draft={draft}
          busy={busy}
          onDraftChange={props.onDraftChange}
          onAutoSave={props.onAutoSave}
          onAllowRefused={props.onAllowRefused}
        />
      ) : null}
      {props.tab === 'personal' ? (
        <PersonalTab draft={draft} status={status} onDraftChange={props.onDraftChange} />
      ) : null}
      {props.tab === 'app' ? (
        <ApplicationTab
          config={config}
          draft={draft}
          authMethod={props.authMethod}
          onReauthorize={props.onReauthorize}
          onManualSetup={props.onManualSetup}
          onClearSecret={props.onClearSecret}
        />
      ) : null}

      <p class="footnote">
        支持文本、引用回复与合并转发；图片/文件仅显示占位说明，不下载内容。长回复按 4000 字符分段；卸载插件会删除已保存密钥与映射。
      </p>
    </div>
  )
}
