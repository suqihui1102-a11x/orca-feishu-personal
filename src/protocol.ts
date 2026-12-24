import type { GroupReplyMode, PersonalConfig } from './config'
// The panel <-> worker contract, declared once and imported by both sides.
// Everything here is plain JSON data; the worker never sends the app secret back.

export interface BotView {
  id: string
  name: string
  agent: string
  paused: boolean
}

export interface LastRefused {
  /**
   * `dm` names a Feishu open_id; `group` names a Feishu chat_id;
   * `group-sender` names the open_id of a sender refused by the strict group
   * sender allowlist, so the panel can offer to add that person there.
   */
  kind: 'dm' | 'group' | 'group-sender'
  id: string
  at: number
}

/** Feishu (China) or Lark (international). Feishu is the default. */
export type QrDomain = 'feishu' | 'lark'

export interface ConfigView extends PersonalConfig {
  appId: string
  domain: QrDomain
  botName: string
  dmAllowlist: string[]
  groupsEnabled: boolean
  groupAllowlist: string[]
  groupSenderAllowlist: string[]
  groupReplyMode: GroupReplyMode
  routableBots: string[]
  meetingExcludedBots: string[]
  onItReaction: boolean
  showProgress: boolean
  replyTimeoutMinutes: number
  hasSecret: boolean
}

export interface ConfigInput extends Partial<PersonalConfig> {
  appId: string
  /** Absent keeps the stored domain. Both setup views may set it. */
  domain?: QrDomain
  botName: string
  dmAllowlist: string[]
  groupsEnabled: boolean
  groupAllowlist: string[]
  groupSenderAllowlist: string[]
  groupReplyMode?: GroupReplyMode
  routableBots?: string[]
  meetingExcludedBots?: string[]
  onItReaction?: boolean
  showProgress: boolean
  replyTimeoutMinutes: number
  /**
   * Request-only: the panel saves the form and then connects itself, so the
   * save must not also reconnect on an App ID change. Never persisted.
   */
  skipReconnect?: boolean
}

/** 单个会议隔离项增量更新请求，仅修改 Worker 最新配置中的 meetingExcludedBots，不回写其他白名单。 */
export interface MeetingExcludedDeltaInput {
  meetingExcludedBotDelta: { bot: string; excluded: boolean }
}

export type ConfigSaveRequest = ConfigInput | MeetingExcludedDeltaInput

export type ConnectionState = 'disconnected' | 'connecting' | 'connected' | 'error'

export interface StatusView {
  pollerState: 'off' | 'running' | 'error'
  pollerError: string | null
  state: ConnectionState
  /** Last sanitized connection error, or null. */
  error: string | null
  lastRefused: LastRefused | null
  appId: string
  hasSecret: boolean
  botName: string
}

export interface ActionResult {
  ok: boolean
  /** A sanitized message when `ok` is false. */
  error?: string
  hasSecret?: boolean
}

/**
 * The one-time app authorization flow. `authUrl` opens Feishu's confirm page;
 * `qrDataUri` is a PNG rendering of that URL (absent when rendering failed).
 *
 * The QR data URI is not a secret, but it still encodes the short-lived
 * authorization URL: do not log it. The app secret is deliberately absent; it
 * travels only from the QR module to the worker's `secrets.set` call. No
 * panel-visible type may carry it.
 */
export interface QrStartResult {
  ok: boolean
  sessionId?: string
  authUrl?: string
  /** `data:image/png;base64,...`, shown directly by the HTML panel. */
  qrDataUri?: string
  /** Seconds the authorization link stays valid. */
  expireIn?: number
  error?: string
}

export type QrSessionStatus = 'polling' | 'success' | 'error' | 'cancelled'

/** Panel-visible progress of one authorization session. Never contains the secret. */
export interface QrUpdateEvent {
  sessionId: string
  status: QrSessionStatus
  appId?: string
  userOpenId?: string
  domain?: QrDomain
  error?: string
}

declare module 'orca' {
  interface PluginRequests {
    'config.get': { output: ConfigView }
    'config.save': { input: ConfigSaveRequest; output: ActionResult }
    'secret.set': { input: { value: string }; output: ActionResult }
    'secret.clear': { output: ActionResult }
    'bots.list': { output: { bots: BotView[]; error?: string } }
    'status.get': { output: StatusView }
    'bridge.connect': { output: ActionResult }
    'bridge.disconnect': { output: ActionResult }
    'qr.start': { input: { domain: QrDomain }; output: QrStartResult }
    'qr.cancel': { input: { sessionId: string }; output: { ok: boolean } }
  }
  interface PluginPanelEvents {
    'status.changed': StatusView
    'config.changed': ConfigView
    'qr.update': QrUpdateEvent
  }
}
