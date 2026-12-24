import type { GroupReplyMode, PersonalConfig } from '../config'
// Pure panel state helpers. This module deliberately has no DOM or `window`
// access so Node tests can cover the view decision, drafts and QR reducer.
import type {
  ConfigInput,
  ConfigView,
  ConnectionState,
  LastRefused,
  QrDomain,
  QrUpdateEvent
} from '../protocol'

export type PanelView = 'setup' | 'settings'

/** Setup is the first-run view until an app id and a stored secret both exist. */
export function decideView(config: Pick<ConfigView, 'appId' | 'hasSecret'>): PanelView {
  return config.appId.trim() !== '' && config.hasSecret ? 'settings' : 'setup'
}

export const CONNECTION_LABEL: Record<ConnectionState, string> = {
  connected: '已连接',
  connecting: '连接中',
  disconnected: '未连接',
  error: '连接错误'
}

export type Tone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger'

export const CONNECTION_TONE: Record<ConnectionState, Tone> = {
  connected: 'success',
  connecting: 'accent',
  disconnected: 'neutral',
  error: 'danger'
}

export const DOMAIN_LABEL: Record<QrDomain, string> = {
  feishu: '飞书（中国）',
  lark: 'Lark（国际版）'
}

export interface DraftConfig extends PersonalConfig {
  appId: string
  domain: QrDomain
  botName: string
  /** One id per line; parsed on save. */
  dmAllowlist: string
  groupsEnabled: boolean
  groupAllowlist: string
  groupSenderAllowlist: string
  groupReplyMode: GroupReplyMode
  /** Names ticked in the routing allowlist. */
  routableBots: string[]
  /** Names excluded from receiving `/meet` Feishu meeting context. */
  meetingExcludedBots: string[]
  onItReaction: boolean
  showProgress: boolean
  replyTimeoutMinutes: number
}

/** Multi-line allowlist fields: edited as text, saved explicitly. */
export type TextDraftKey = 'dmAllowlist' | 'groupAllowlist' | 'groupSenderAllowlist'

/**
 * Fields whose controls save on change. They never carry the raw allowlist
 * textarea contents, so an auto-save cannot commit a half-typed id.
 */
export type DiscreteDraftKey =
  | 'botName'
  | 'groupsEnabled'
  | 'groupReplyMode'
  | 'routableBots'
  | 'meetingExcludedBots'
  | 'onItReaction'
  | 'showProgress'
  | 'replyTimeoutMinutes'

/** 普通自动保存允许提交的离散字段（类型层禁止误传会议隔离名单，必须走增量 delta 接口）。 */
export type AutoSavePatch = Partial<
  Pick<DraftConfig, Exclude<DiscreteDraftKey, 'meetingExcludedBots'>>
>

export const TEXT_DRAFT_KEYS: readonly TextDraftKey[] = [
  'dmAllowlist',
  'groupAllowlist',
  'groupSenderAllowlist'
]

export const DISCRETE_DRAFT_KEYS: readonly DiscreteDraftKey[] = [
  'botName',
  'groupsEnabled',
  'groupReplyMode',
  'routableBots',
  'meetingExcludedBots',
  'onItReaction',
  'showProgress',
  'replyTimeoutMinutes'
]

export function isDiscreteDraftKey(key: string): key is DiscreteDraftKey {
  return (DISCRETE_DRAFT_KEYS as readonly string[]).includes(key)
}

export function personalFields(value: PersonalConfig): PersonalConfig {
  const { ownerOpenId, personalPollIntervalSec, personalSelfAtEnabled, personalChats } = value
  return { ownerOpenId, personalPollIntervalSec, personalSelfAtEnabled, personalChats }
}

export const PERSONAL_KEYS = [
  'ownerOpenId', 'personalSelfAtEnabled', 'personalPollIntervalSec', 'personalChats'
] as const

export function dirtyPersonalFields(draft: PersonalConfig, saved: PersonalConfig): Partial<PersonalConfig> {
  const patch: Partial<PersonalConfig> = personalFields(draft)
  for (const key of PERSONAL_KEYS) {
    if (draft[key] === saved[key] || (key === 'personalChats' &&
        JSON.stringify(draft[key]) === JSON.stringify(saved[key]))) delete patch[key]
  }
  return patch
}

export function validPollInterval(seconds: number): boolean {
  return Number.isInteger(seconds) && seconds >= 5 && seconds <= 120
}

export function draftFromConfig(config: ConfigView): DraftConfig {
  return {
    ...personalFields(config),
    appId: config.appId,
    domain: config.domain,
    botName: config.botName,
    dmAllowlist: idsToText(config.dmAllowlist),
    groupsEnabled: config.groupsEnabled,
    groupAllowlist: idsToText(config.groupAllowlist),
    groupSenderAllowlist: idsToText(config.groupSenderAllowlist),
    groupReplyMode: config.groupReplyMode,
    routableBots: [...config.routableBots],
    meetingExcludedBots: [...config.meetingExcludedBots],
    onItReaction: config.onItReaction,
    showProgress: config.showProgress,
    replyTimeoutMinutes: config.replyTimeoutMinutes
  }
}

const parsedIdLinesCache = new Map<string, readonly string[]>()
const MAX_ID_LINES_CACHE = 16

/** Splits a textarea into ids: trims, drops blanks and `#` comments, dedupes (memoized by raw text). */
export function parseIdLines(text: string): string[] {
  const hit = parsedIdLinesCache.get(text)
  if (hit) return [...hit]
  const seen = new Set<string>()
  const out: string[] = []
  for (const raw of text.split(/\r?\n/)) {
    const value = raw.trim()
    if (!value || value.startsWith('#')) continue
    if (seen.has(value)) continue
    seen.add(value)
    out.push(value)
  }
  if (parsedIdLinesCache.size >= MAX_ID_LINES_CACHE) {
    const oldest = parsedIdLinesCache.keys().next().value
    if (oldest !== undefined) parsedIdLinesCache.delete(oldest)
  }
  parsedIdLinesCache.set(text, out)
  return [...out]
}

export function idsToText(ids: readonly string[]): string {
  return ids.join('\n')
}

/**
 * Appends an id to a textarea draft without rewriting what is already there:
 * comments, blank lines and spacing survive. Already-present ids leave the
 * text untouched; blank ids are ignored.
 */
export function appendAllowedId(text: string, id: string): string {
  const value = id.trim()
  if (!value) return text
  const ids = parseIdLines(text)
  if (ids.includes(value)) return text
  const kept = text.replace(/\s+$/, '')
  return kept ? `${kept}\n${value}` : value
}

/** The draft from the settings view, in the shape `config.save` takes. */
export function draftToInput(draft: DraftConfig, personal: Partial<PersonalConfig> = personalFields(draft)): ConfigInput {
  if (personal.personalPollIntervalSec !== undefined && !validPollInterval(personal.personalPollIntervalSec)) {
    throw new Error('轮询间隔请填写 5–120 之间的整数。')
  }
  return {
    ...personal,
    appId: draft.appId.trim(),
    domain: draft.domain,
    botName: draft.botName.trim(),
    dmAllowlist: parseIdLines(draft.dmAllowlist),
    groupsEnabled: draft.groupsEnabled,
    groupAllowlist: parseIdLines(draft.groupAllowlist),
    groupSenderAllowlist: parseIdLines(draft.groupSenderAllowlist),
    groupReplyMode: draft.groupReplyMode,
    routableBots: draft.routableBots,
    meetingExcludedBots: draft.meetingExcludedBots,
    onItReaction: draft.onItReaction,
    showProgress: draft.showProgress,
    replyTimeoutMinutes: draft.replyTimeoutMinutes
  }
}

/** True when saving the draft would change what the worker stores. */
export function isConfigDirty(draft: DraftConfig, saved: ConfigView): boolean {
  return (
    Object.keys(dirtyPersonalFields(draft, saved)).length > 0 ||
    draft.appId.trim() !== saved.appId.trim() ||
    draft.domain !== saved.domain ||
    draft.botName.trim() !== saved.botName.trim() ||
    !sameList(parseIdLines(draft.dmAllowlist), saved.dmAllowlist) ||
    draft.groupsEnabled !== saved.groupsEnabled ||
    !sameList(parseIdLines(draft.groupAllowlist), saved.groupAllowlist) ||
    !sameList(parseIdLines(draft.groupSenderAllowlist), saved.groupSenderAllowlist) ||
    draft.groupReplyMode !== saved.groupReplyMode ||
    !sameList(draft.routableBots, saved.routableBots) ||
    !sameList(draft.meetingExcludedBots, saved.meetingExcludedBots) ||
    draft.onItReaction !== saved.onItReaction ||
    draft.showProgress !== saved.showProgress ||
    draft.replyTimeoutMinutes !== saved.replyTimeoutMinutes
  )
}

function sameList(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((value, index) => value === right[index])
}

/** The allowlist textareas whose current text differs from what was saved. */
export function dirtyTextKeys(draft: DraftConfig, saved: ConfigView): TextDraftKey[] {
  return TEXT_DRAFT_KEYS.filter((key) => !sameList(parseIdLines(draft[key]), saved[key]))
}

export function countDirtyTextKeys(draft: DraftConfig, saved: ConfigView): number {
  return dirtyTextKeys(draft, saved).length + Number(Object.keys(dirtyPersonalFields(draft, saved)).length > 0)
}

export type DraftRefusedKind = LastRefused['kind']

/** The textarea that owns a refused id, by the source kind. */
export function textKeyForRefused(kind: DraftRefusedKind): TextDraftKey {
  if (kind === 'dm') return 'dmAllowlist'
  if (kind === 'group-sender') return 'groupSenderAllowlist'
  return 'groupAllowlist'
}

/** Returns a copy of `draft` with one allowlist textarea replaced. */
export function withTextDraft(draft: DraftConfig, key: TextDraftKey, text: string): DraftConfig {
  switch (key) {
    case 'dmAllowlist':
      return { ...draft, dmAllowlist: text }
    case 'groupAllowlist':
      return { ...draft, groupAllowlist: text }
    case 'groupSenderAllowlist':
      return { ...draft, groupSenderAllowlist: text }
  }
}

/**
 * The request an auto-saved discrete control sends: only the fields in its own
 * patch, merged onto the last saved config when the queued request actually
 * runs. A half-written textarea is deliberately never included, and a patch
 * from an earlier, failed save is never re-sent by a later one.
 */
export function buildDiscreteSaveInput(
  saved: ConfigView,
  patch: Partial<DraftConfig>
): ConfigInput {
  const merged = draftFromConfig(saved)
  if (patch.botName !== undefined) merged.botName = patch.botName
  if (patch.groupsEnabled !== undefined) merged.groupsEnabled = patch.groupsEnabled
  if (patch.groupReplyMode !== undefined) merged.groupReplyMode = patch.groupReplyMode
  if (patch.routableBots !== undefined) merged.routableBots = [...patch.routableBots]
  if (patch.meetingExcludedBots !== undefined) {
    merged.meetingExcludedBots = [...patch.meetingExcludedBots]
  }
  if (patch.onItReaction !== undefined) merged.onItReaction = patch.onItReaction
  if (patch.showProgress !== undefined) merged.showProgress = patch.showProgress
  if (patch.replyTimeoutMinutes !== undefined) {
    merged.replyTimeoutMinutes = patch.replyTimeoutMinutes
  }
  const input = draftToInput(merged)
  // 未显式修改会议隔离名单时省略该字段，避免并发面板的自动保存覆盖另一面板刚加上的禁止项。
  if (patch.meetingExcludedBots === undefined) delete input.meetingExcludedBots
  return input
}

/** The explicit "save whitelist" request: everything the user sees, parsed. */
export function buildTextSaveInput(saved: ConfigView, draft: DraftConfig): ConfigInput {
  const input: ConfigInput = {
    ...draftToInput(draft, dirtyPersonalFields(draft, saved)),
    appId: saved.appId,
    domain: saved.domain
  }
  delete input.meetingExcludedBots
  return input
}

function addToList(list: readonly string[], id: string): string[] {
  const value = id.trim()
  if (!value || list.includes(value)) return [...list]
  return [...list, value]
}

/** Persists a refused id on top of the saved lists only, never the draft text. */
export function buildRefusedSaveInput(saved: ConfigView, kind: DraftRefusedKind, id: string): ConfigInput {
  const input = draftToInput(draftFromConfig(saved))
  delete input.meetingExcludedBots
  if (kind === 'dm') input.dmAllowlist = addToList(input.dmAllowlist, id)
  else if (kind === 'group-sender') input.groupSenderAllowlist = addToList(input.groupSenderAllowlist, id)
  else input.groupAllowlist = addToList(input.groupAllowlist, id)
  return input
}

/**
 * Adds a refused id to the matching textarea draft, keeping every other
 * unsaved line and comment exactly as typed.
 */
export function appendRefusedToDraft(
  draft: DraftConfig,
  kind: DraftRefusedKind,
  id: string
): DraftConfig {
  const key = textKeyForRefused(kind)
  return withTextDraft(draft, key, appendAllowedId(draft[key], id))
}

/** Restores every allowlist textarea from the last saved config. */
export function revertTextDraft(draft: DraftConfig, saved: ConfigView): DraftConfig {
  return {
    ...draft,
    ...personalFields(saved),
    dmAllowlist: idsToText(saved.dmAllowlist),
    groupAllowlist: idsToText(saved.groupAllowlist),
    groupSenderAllowlist: idsToText(saved.groupSenderAllowlist)
  }
}

/**
 * Applies a server config while keeping work the user has not saved yet:
 * dirty allowlist textareas stay untouched, and only discrete controls whose
 * save is still in flight (`pendingDiscreteKeys`) keep their optimistic value.
 * Every other discrete control follows the server, so a normalized or clipped
 * value is never stuck behind a local draft that happens to match `previous`.
 */
export function mergeConfigIntoDraft(
  next: ConfigView,
  draft: DraftConfig,
  previous: ConfigView,
  pendingDiscreteKeys: ReadonlySet<DiscreteDraftKey> = new Set()
): DraftConfig {
  const merged = draftFromConfig(next)
  Object.assign(merged, dirtyPersonalFields(draft, previous))
  // 密钥状态广播不能清空手动接入时尚未保存的应用信息。
  if (next.appId === previous.appId && next.domain === previous.domain) {
    merged.appId = draft.appId
    merged.domain = draft.domain
  }
  for (const key of TEXT_DRAFT_KEYS) {
    if (!sameList(parseIdLines(draft[key]), previous[key])) merged[key] = draft[key]
  }
  if (pendingDiscreteKeys.has('botName')) merged.botName = draft.botName
  if (pendingDiscreteKeys.has('groupsEnabled')) merged.groupsEnabled = draft.groupsEnabled
  if (pendingDiscreteKeys.has('groupReplyMode')) merged.groupReplyMode = draft.groupReplyMode
  if (pendingDiscreteKeys.has('routableBots')) merged.routableBots = [...draft.routableBots]
  if (pendingDiscreteKeys.has('meetingExcludedBots')) {
    merged.meetingExcludedBots = [...draft.meetingExcludedBots]
  }
  if (pendingDiscreteKeys.has('onItReaction')) merged.onItReaction = draft.onItReaction
  if (pendingDiscreteKeys.has('showProgress')) merged.showProgress = draft.showProgress
  if (pendingDiscreteKeys.has('replyTimeoutMinutes')) {
    merged.replyTimeoutMinutes = draft.replyTimeoutMinutes
  }
  return merged
}

function discreteValueMatches(
  draft: DraftConfig,
  values: Partial<DraftConfig>,
  key: DiscreteDraftKey
): boolean {
  switch (key) {
    case 'botName':
      return draft.botName === values.botName
    case 'groupsEnabled':
      return draft.groupsEnabled === values.groupsEnabled
    case 'groupReplyMode':
      return draft.groupReplyMode === values.groupReplyMode
    case 'routableBots':
      return sameList(draft.routableBots, values.routableBots ?? [])
    case 'meetingExcludedBots':
      return sameList(draft.meetingExcludedBots, values.meetingExcludedBots ?? [])
    case 'onItReaction':
      return draft.onItReaction === values.onItReaction
    case 'showProgress':
      return draft.showProgress === values.showProgress
    case 'replyTimeoutMinutes':
      return draft.replyTimeoutMinutes === values.replyTimeoutMinutes
  }
}

/**
 * Rolls back a failed optimistic auto-save. A field is restored only if it
 * still holds the value that failed to save; a newer edit is left alone.
 */
export function rollbackDiscreteDraft(
  draft: DraftConfig,
  attempted: Partial<DraftConfig>,
  saved: ConfigView,
  keys: readonly DiscreteDraftKey[]
): DraftConfig {
  let next = draft
  for (const key of keys) {
    if (!discreteValueMatches(draft, attempted, key)) continue
    switch (key) {
      case 'botName':
        next = { ...next, botName: saved.botName }
        break
      case 'groupsEnabled':
        next = { ...next, groupsEnabled: saved.groupsEnabled }
        break
      case 'groupReplyMode':
        next = { ...next, groupReplyMode: saved.groupReplyMode }
        break
      case 'routableBots':
        next = { ...next, routableBots: [...saved.routableBots] }
        break
      case 'meetingExcludedBots':
        next = { ...next, meetingExcludedBots: [...saved.meetingExcludedBots] }
        break
      case 'onItReaction':
        next = { ...next, onItReaction: saved.onItReaction }
        break
      case 'showProgress':
        next = { ...next, showProgress: saved.showProgress }
        break
      case 'replyTimeoutMinutes':
        next = { ...next, replyTimeoutMinutes: saved.replyTimeoutMinutes }
        break
    }
  }
  return next
}

export type QrViewStatus = 'idle' | 'polling' | 'success' | 'error' | 'cancelled'

export interface QrSessionView {
  sessionId: string
  authUrl: string
  qrDataUri?: string
  expireIn?: number
}

export interface QrState {
  status: QrViewStatus
  session: QrSessionView | null
  error: string | null
  /** A request is in flight: starting, cancelling or waiting for a start result. */
  busy: boolean
}

export const INITIAL_QR_STATE: QrState = {
  status: 'idle',
  session: null,
  error: null,
  busy: false
}

export type QrAction =
  | { type: 'start' }
  | { type: 'ready'; session: QrSessionView }
  | { type: 'failed'; error: string }
  | { type: 'cancel-requested' }
  | { type: 'update'; event: QrUpdateEvent }

export const QR_STATUS_LABEL: Record<QrViewStatus, string> = {
  idle: '未开始',
  polling: '等待手机确认',
  success: '已成功授权',
  error: '授权失败',
  cancelled: '已取消'
}

export const QR_STATUS_TONE: Record<QrViewStatus, Tone> = {
  idle: 'neutral',
  polling: 'accent',
  success: 'success',
  error: 'danger',
  cancelled: 'warning'
}

export function qrReducer(state: QrState, action: QrAction): QrState {
  switch (action.type) {
    case 'start':
      return { status: 'idle', session: null, error: null, busy: true }
    case 'ready':
      return { status: 'polling', session: action.session, error: null, busy: false }
    case 'failed':
      return { status: 'error', session: null, error: action.error, busy: false }
    case 'cancel-requested':
      return { ...state, busy: true }
    case 'update':
      if (action.event.sessionId !== state.session?.sessionId) return state
      switch (action.event.status) {
        case 'success':
          return { status: 'success', session: null, error: null, busy: false }
        case 'error':
          return {
            status: 'error',
            session: null,
            error: action.event.error ?? '授权失败，请重试。',
            busy: false
          }
        case 'cancelled':
          return {
            status: 'cancelled',
            session: null,
            error: action.event.error ?? '授权已取消。',
            busy: false
          }
        case 'polling':
        default:
          return { ...state, status: 'polling', busy: false }
      }
  }
}
