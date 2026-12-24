/** @jsxImportSource preact */
import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks'
import type { JSX } from 'preact'
import { DEFAULT_CONFIG, toggleBotName } from '../config'
import type { BotView, ConfigSaveRequest, ConfigView, LastRefused, QrDomain, StatusView } from '../protocol'
import { describeError, frameApi, openExternal, request } from './api'
import { Alert, BrandMark, Modal, Skeleton, StatusPill, Toast } from './components'
import { Settings, type SettingsTab } from './settings'
import { Setup, type SetupTab } from './setup'
import {
  CONNECTION_LABEL,
  CONNECTION_TONE,
  appendRefusedToDraft,
  buildDiscreteSaveInput,
  buildRefusedSaveInput,
  buildTextSaveInput,
  countDirtyTextKeys,
  decideView,
  dirtyPersonalFields,
  dirtyTextKeys,
  draftFromConfig,
  draftToInput,
  PERSONAL_KEYS,
  personalFields,
  INITIAL_QR_STATE,
  isDiscreteDraftKey,
  mergeConfigIntoDraft,
  qrReducer,
  revertTextDraft,
  rollbackDiscreteDraft,
  textKeyForRefused,
  withTextDraft,
  type AutoSavePatch,
  type DiscreteDraftKey,
  type DraftConfig,
  type PanelView,
  type QrAction
} from './state'

const EMPTY_CONFIG: ConfigView = {
  ...DEFAULT_CONFIG,
  hasSecret: false
}

type ToastTone = 'success' | 'danger' | 'info'
interface ToastState {
  id: number
  text: string
  tone: ToastTone
}

/** An action that leaves the settings form while a whitelist draft is dirty. */
type LeaveIntent = 'connect' | 'disconnect' | 'reauthorize' | 'manual'

export function App(): JSX.Element {
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [view, setView] = useState<PanelView>('setup')
  const [config, setConfig] = useState<ConfigView>(EMPTY_CONFIG)
  const [status, setStatus] = useState<StatusView | null>(null)
  const [draft, setDraft] = useState<DraftConfig>(() => draftFromConfig(EMPTY_CONFIG))
  const [qrDomain, setQrDomain] = useState<QrDomain>('feishu')
  const [qr, setQr] = useState(INITIAL_QR_STATE)
  const qrRef = useRef(qr)
  // 事件可能在下一次渲染前到达，同步更新会话和防重入状态。
  const dispatchQr = useCallback((action: QrAction) => {
    qrRef.current = qrReducer(qrRef.current, action)
    setQr(qrRef.current)
  }, [])

  const [setupTab, setSetupTab] = useState<SetupTab>('qr')
  const [secretInput, setSecretInput] = useState('')
  const [setupError, setSetupError] = useState<string | null>(null)
  const [secretBusy, setSecretBusy] = useState(false)

  const [settingsTab, setSettingsTab] = useState<SettingsTab>('connect')
  const [settingsError, setSettingsError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [savingText, setSavingText] = useState(false)
  const [authMethod, setAuthMethod] = useState('未配置')

  const [bots, setBots] = useState<BotView[]>([])
  const [botsError, setBotsError] = useState<string | null>(null)
  const [botsLoading, setBotsLoading] = useState(false)

  const [confirmClear, setConfirmClear] = useState(false)
  const [pendingLeave, setPendingLeave] = useState<LeaveIntent | null>(null)
  const [toast, setToast] = useState<ToastState | null>(null)
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const configRef = useRef<ConfigView>(config)
  const draftRef = useRef<DraftConfig>(draft)
  /** Saves run one at a time so rapid toggles cannot overwrite each other. */
  const saveChain = useRef<Promise<void>>(Promise.resolve())
  /** Synchronous re-entry guard: state alone can lag behind a double click. */
  const savingTextRef = useRef(false)
  /**
   * How many queued saves still carry each discrete key. Only these keep their
   * optimistic value when a server config arrives; server normalization wins
   * for every key that is not in flight.
   */
  const pendingDiscreteRef = useRef<Map<DiscreteDraftKey, number>>(new Map())
  const hotkeyState = useRef({
    textDirty: false,
    busy: false,
    saveText: (): Promise<boolean> => Promise.resolve(false)
  })

  const showToast = useCallback((text: string, tone: ToastTone = 'info'): void => {
    if (toastTimer.current) clearTimeout(toastTimer.current)
    setToast({ id: Date.now(), text, tone })
    toastTimer.current = setTimeout(() => setToast(null), 3200)
  }, [])

  useEffect(() => {
    return () => {
      if (toastTimer.current) clearTimeout(toastTimer.current)
    }
  }, [])

  const refreshBots = useCallback(
    async (announce: boolean): Promise<void> => {
      setBotsLoading(true)
      try {
        const result = await request('bots.list')
        setBots(result.bots)
        setBotsError(result.error ?? null)
        if (announce) {
          if (result.error) showToast(`读取 Bot 列表失败：${result.error}`, 'danger')
          else showToast(`已刷新，共 ${result.bots.length} 个 Bot。`, 'success')
        }
      } catch (error) {
        const message = describeError(error)
        setBotsError(message)
        if (announce) showToast(message, 'danger')
      } finally {
        setBotsLoading(false)
      }
    },
    [showToast]
  )

  const commitConfig = useCallback((next: ConfigView): void => {
    configRef.current = next
    setConfig(next)
  }, [])

  const commitDraft = useCallback((next: DraftConfig): void => {
    draftRef.current = next
    setDraft(next)
  }, [])

  /** First load: both the saved snapshot and the form start from the server. */
  const resetFromServer = useCallback(
    (next: ConfigView): void => {
      commitConfig(next)
      commitDraft(draftFromConfig(next))
      setQrDomain(next.domain)
    },
    [commitConfig, commitDraft]
  )

  /**
   * Every later server update (config.changed, refreshConfig, QR success) keeps
   * dirty textarea drafts and in-flight optimistic controls intact.
   */
  const mergeFromServer = useCallback(
    (next: ConfigView): void => {
      const pending = new Set(pendingDiscreteRef.current.keys())
      const merged = mergeConfigIntoDraft(next, draftRef.current, configRef.current, pending)
      commitConfig(next)
      commitDraft(merged)
      setQrDomain(next.domain)
    },
    [commitConfig, commitDraft]
  )

  const mounted = useRef(false)
  const loadInitial = useCallback(async () => {
    setLoadError(null)
    setLoading(true)
    try {
      const [configView, statusView] = await Promise.all([
        request('config.get'),
        request('status.get')
      ])
      if (!mounted.current) return
      resetFromServer(configView)
      setStatus(statusView)
      setView(configView.personalSelfAtEnabled ? 'settings' : decideView(configView))
      setAuthMethod(configView.appId.trim() ? '已配置' : '未配置')
      setLoading(false)
      await refreshBots(false)
    } catch (error) {
      if (!mounted.current) return
      setLoadError(describeError(error))
      setLoading(false)
    }
  }, [resetFromServer, refreshBots])

  useEffect(() => {
    mounted.current = true
    void loadInitial()
    return () => {
      mounted.current = false
    }
  }, [loadInitial])

  useEffect(() => {
    const frame = frameApi()
    if (!frame) return
    const subscriptions = [
      frame.plugin.on('status.changed', (next) => setStatus(next)),
      frame.plugin.on('config.changed', (next) => mergeFromServer(next)),
      frame.plugin.on('qr.update', (event) => {
        if (event.sessionId !== qrRef.current.session?.sessionId) return
        dispatchQr({ type: 'update', event })
        if (event.status !== 'success') return
        setAuthMethod('一键授权')
        setSetupError(null)
        showToast('授权成功，App Secret 已保存到系统密钥库', 'success')
        void (async () => {
          try {
            const [nextConfig, nextStatus] = await Promise.all([
              request('config.get'),
              request('status.get')
            ])
            mergeFromServer(nextConfig)
            setStatus(nextStatus)
            setView(decideView(nextConfig))
          } catch (error) {
            showToast(describeError(error), 'danger')
          }
        })()
      })
    ]
    return () => {
      for (const subscription of subscriptions) subscription.dispose()
    }
  }, [dispatchQr, mergeFromServer, showToast])

  // Closing the panel mid-scan stops the SDK session; fire-and-forget.
  useEffect(() => {
    return () => {
      const session = qrRef.current.session
      if (session) void request('qr.cancel', { sessionId: session.sessionId }).catch(() => undefined)
    }
  }, [])

  const patchDraft = useCallback(
    (patch: Partial<DraftConfig>): void => {
      commitDraft({ ...draftRef.current, ...patch })
    },
    [commitDraft]
  )

  const textDirtyGroups = useMemo(
    () => countDirtyTextKeys(draft, config),
    [draft, config]
  )
  const textDirty = textDirtyGroups > 0
  const configured = config.appId.trim() !== '' && config.hasSecret
  const canOpenExternal = Boolean(frameApi()?.shell)

  const refreshConfig = useCallback(async (): Promise<ConfigView> => {
    const next = await request('config.get')
    mergeFromServer(next)
    return next
  }, [mergeFromServer])

  const refreshStatus = useCallback(async (): Promise<void> => {
    try {
      setStatus(await request('status.get'))
    } catch {
      // Keep the last status.
    }
  }, [])

  /** Runs one task after every earlier queued task, never concurrently. */
  const runExclusive = useCallback(<T,>(task: () => Promise<T>): Promise<T> => {
    const next = saveChain.current.then(task, task)
    saveChain.current = next.then(
      () => undefined,
      () => undefined
    )
    return next
  }, [])

  /** Drops one reference for each discrete key the finished save carried. */
  const releasePending = useCallback((keys: readonly DiscreteDraftKey[]): void => {
    for (const key of keys) {
      const count = pendingDiscreteRef.current.get(key) ?? 0
      if (count <= 1) pendingDiscreteRef.current.delete(key)
      else pendingDiscreteRef.current.set(key, count - 1)
    }
  }, [])

  /**
   * Queues one config.save after every earlier save. Inputs may be built when
   * the request actually runs, so they always merge onto the newest saved
   * snapshot rather than a stale one captured at click time.
   */
  const enqueueSave = useCallback(
    (
      input: ConfigSaveRequest | (() => ConfigSaveRequest),
      options: {
        successToast?: string
        onSuccess?: () => void
        onFailure?: (message: string) => void
        /** Discrete keys this save carries; released before the refresh. */
        pendingKeys?: readonly DiscreteDraftKey[]
      } = {}
    ): Promise<boolean> => {
      return runExclusive(async (): Promise<boolean> => {
        let released = false
        const release = (): void => {
          if (released) return
          released = true
          releasePending(options.pendingKeys ?? [])
        }
        try {
          const payload = typeof input === 'function' ? input() : input
          // 自动保存与添加白名单只写自己的改动，避免覆盖其他面板刚保存的个人设置。
          if (!('meetingExcludedBotDelta' in payload)) {
            for (const key of PERSONAL_KEYS) {
              if (payload[key] === configRef.current[key]) delete payload[key]
            }
          }
          const saved = await request('config.save', payload)
          // The request is settled: later server reads must see the server's
          // value, so the optimistic hold is dropped before the refresh.
          release()
          if (!saved.ok) {
            const message = saved.error ?? '保存配置失败。'
            options.onFailure?.(message)
            return false
          }
          await refreshConfig()
          await refreshStatus()
          if (options.successToast) showToast(options.successToast, 'success')
          options.onSuccess?.()
          return true
        } catch (error) {
          release()
          options.onFailure?.(describeError(error))
          return false
        }
      })
    },
    [refreshConfig, refreshStatus, releasePending, runExclusive, showToast]
  )

  /** 共用乐观保存流程：引用计数护栏 + 队列化提交 + 失败自动回滚。 */
  const commitOptimisticSave = useCallback(
    (
      patch: Partial<DraftConfig>,
      keys: readonly DiscreteDraftKey[],
      buildPayload: () => ConfigSaveRequest
    ): void => {
      for (const key of keys) {
        pendingDiscreteRef.current.set(key, (pendingDiscreteRef.current.get(key) ?? 0) + 1)
      }
      commitDraft({ ...draftRef.current, ...patch })
      setSettingsError(null)
      void enqueueSave(buildPayload, {
        successToast: '已自动保存',
        pendingKeys: keys,
        onFailure: (message) => {
          commitDraft(rollbackDiscreteDraft(draftRef.current, patch, configRef.current, keys))
          setSettingsError(message)
          showToast(message, 'danger')
        }
      })
    },
    [commitDraft, enqueueSave, showToast]
  )

  /** Optimistically applies a discrete control, then saves it in the queue. */
  const autoSave = useCallback(
    (patch: AutoSavePatch): void => {
      const keys = Object.keys(patch).filter(isDiscreteDraftKey) as DiscreteDraftKey[]
      // Only this patch is captured. The base config is read when the queued
      // request runs, so an earlier failed field is never re-sent with it.
      commitOptimisticSave(patch, keys, () => buildDiscreteSaveInput(configRef.current, patch))
    },
    [commitOptimisticSave]
  )

  /** 增量切换单个会议隔离 Bot，由 Worker 合并到最新配置，避免两面板并发勾选互相覆盖。 */
  const toggleMeetingExcluded = useCallback(
    (botName: string, excluded: boolean): void => {
      const target = botName.trim()
      if (!target) return
      const nextList = toggleBotName(draftRef.current.meetingExcludedBots, target, excluded)
      commitOptimisticSave({ meetingExcludedBots: nextList }, ['meetingExcludedBots'], () => ({
        meetingExcludedBotDelta: { bot: target, excluded }
      }))
    },
    [commitOptimisticSave]
  )

  /** Saves the three allowlist textareas; ignores re-entry while in flight. */
  const saveText = useCallback((): Promise<boolean> => {
    if (savingTextRef.current) return Promise.resolve(false)
    savingTextRef.current = true
    setSavingText(true)
    setSettingsError(null)
    // 只快照本地改过的字段，排队期间其他面板的改动以最新配置为准。
    const clicked = draftRef.current
    const saved = configRef.current
    const patch: Partial<DraftConfig> = dirtyPersonalFields(clicked, saved)
    for (const key of dirtyTextKeys(clicked, saved)) patch[key] = clicked[key]
    return enqueueSave(
      () => buildTextSaveInput(configRef.current, { ...draftFromConfig(configRef.current), ...patch }),
      {
        successToast: '已保存',
        onSuccess: () => {
          const newer = dirtyPersonalFields(draftRef.current, clicked)
          commitDraft({ ...draftRef.current, ...personalFields(configRef.current), ...newer })
        },
        onFailure: (message) => {
          setSettingsError(message)
          showToast(message, 'danger')
        }
      }
    ).finally(() => {
      savingTextRef.current = false
      setSavingText(false)
    })
  }, [commitDraft, enqueueSave, showToast])

  const revertText = useCallback((): void => {
    commitDraft(revertTextDraft(draftRef.current, configRef.current))
  }, [commitDraft])

  /**
   * "Add to allowlist" persists immediately, but the saved request only adds
   * the id to the last saved lists. The textarea draft receives the same id
   * without committing anything else the user has typed.
   */
  const allowRefused = useCallback(
    (refused: LastRefused): Promise<boolean> => {
      const field = textKeyForRefused(refused.kind)
      const before = draftRef.current[field]
      const nextDraft = appendRefusedToDraft(draftRef.current, refused.kind, refused.id)
      const appended = nextDraft[field]
      commitDraft(nextDraft)
      setSettingsError(null)
      return enqueueSave(() => buildRefusedSaveInput(configRef.current, refused.kind, refused.id), {
        successToast: '已加入白名单并立即生效',
        onFailure: (message) => {
          if (draftRef.current[field] === appended) {
            commitDraft(withTextDraft(draftRef.current, field, before))
          }
          setSettingsError(message)
          showToast(message, 'danger')
        }
      })
    },
    [commitDraft, enqueueSave, showToast]
  )

  const startQr = useCallback(async (): Promise<void> => {
    if (qrRef.current.busy) return
    dispatchQr({ type: 'start' })
    setSetupError(null)
    try {
      const result = await request('qr.start', { domain: qrDomain })
      if (result.ok && result.sessionId && result.authUrl) {
        dispatchQr({
          type: 'ready',
          session: {
            sessionId: result.sessionId,
            authUrl: result.authUrl,
            ...(result.qrDataUri ? { qrDataUri: result.qrDataUri } : {}),
            ...(result.expireIn !== undefined ? { expireIn: result.expireIn } : {})
          }
        })
      } else {
        dispatchQr({ type: 'failed', error: result.error ?? '生成授权链接失败。' })
      }
    } catch (error) {
      dispatchQr({ type: 'failed', error: describeError(error) })
    }
  }, [dispatchQr, qrDomain])

  const cancelQr = useCallback(async (): Promise<void> => {
    const session = qrRef.current.session
    if (!session) return
    dispatchQr({ type: 'cancel-requested' })
    try {
      await request('qr.cancel', { sessionId: session.sessionId })
    } catch (error) {
      dispatchQr({ type: 'failed', error: describeError(error) })
    }
  }, [dispatchQr])

  const openAuthUrl = useCallback(
    (url: string): void => {
      void (async () => {
        try {
          const opened = await openExternal(url)
          if (!opened) showToast('未打开浏览器（可能已取消）。', 'info')
        } catch (error) {
          showToast(describeError(error), 'danger')
        }
      })()
    },
    [showToast]
  )

  const saveSecret = useCallback(async (): Promise<void> => {
    const value = secretInput.trim()
    if (!value) {
      setSetupError('请先输入 App Secret。')
      return
    }
    setSecretBusy(true)
    setSetupError(null)
    try {
      const result = await request('secret.set', { value })
      if (!result.ok) {
        setSetupError(result.error ?? '保存密钥失败。')
        return
      }
      commitConfig({ ...configRef.current, hasSecret: true })
      setSecretInput('')
      showToast('App Secret 已保存到系统密钥库。', 'success')
      await refreshStatus()
    } catch (error) {
      setSetupError(describeError(error))
    } finally {
      setSecretBusy(false)
    }
  }, [commitConfig, refreshStatus, secretInput, showToast])

  const clearSecret = useCallback(async (): Promise<void> => {
    setBusy(true)
    setSetupError(null)
    setSettingsError(null)
    try {
      const result = await request('secret.clear')
      if (!result.ok) {
        const message = result.error ?? '清除密钥失败。'
        if (view === 'setup') setSetupError(message)
        else setSettingsError(message)
        return
      }
      commitConfig({ ...configRef.current, hasSecret: false })
      setConfirmClear(false)
      showToast('App Secret 已清除。', 'success')
      await refreshStatus()
    } catch (error) {
      const message = describeError(error)
      if (view === 'setup') setSetupError(message)
      else setSettingsError(message)
    } finally {
      setBusy(false)
    }
  }, [commitConfig, refreshStatus, showToast, view])

  const saveAndEnter = useCallback(async (): Promise<void> => {
    if (!draftRef.current.appId.trim()) return
    setBusy(true)
    setSetupError(null)
    try {
      const payload = draftToInput(draftRef.current, dirtyPersonalFields(draftRef.current, configRef.current))
      if (JSON.stringify(payload.meetingExcludedBots) === JSON.stringify(configRef.current.meetingExcludedBots)) {
        delete payload.meetingExcludedBots
      }
      const saved = await request('config.save', {
        ...payload,
        skipReconnect: true
      })
      if (!saved.ok) {
        setSetupError(saved.error ?? '保存配置失败。')
        return
      }
      await refreshConfig()
      setAuthMethod('手动填写')
      setView('settings')
      setSettingsTab('connect')
      showToast('配置已保存。', 'success')
    } catch (error) {
      setSetupError(describeError(error))
    } finally {
      setBusy(false)
    }
  }, [refreshConfig, showToast])

  const connect = useCallback(async (): Promise<boolean> => {
    setBusy(true)
    setSettingsError(null)
    try {
      // Join the save queue so an in-flight auto-save cannot race this write.
      return await runExclusive(async (): Promise<boolean> => {
        // Save first so the connection uses what is on screen. skipReconnect
        // keeps the save from opening a second connection.
        const payload = draftToInput(draftRef.current, dirtyPersonalFields(draftRef.current, configRef.current))
        if (JSON.stringify(payload.meetingExcludedBots) === JSON.stringify(configRef.current.meetingExcludedBots)) {
          delete payload.meetingExcludedBots
        }
        const saved = await request('config.save', {
          ...payload,
          skipReconnect: true
        })
        if (!saved.ok) {
          setSettingsError(saved.error ?? '保存配置失败。')
          return false
        }
        await refreshConfig()
        const result = await request('bridge.connect')
        if (!result.ok) {
          setSettingsError(result.error ?? '连接失败。')
          showToast(result.error ?? '连接失败。', 'danger')
          return false
        }
        showToast('已发起连接。', 'success')
        await refreshStatus()
        return true
      })
    } catch (error) {
      const message = describeError(error)
      setSettingsError(message)
      showToast(message, 'danger')
      return false
    } finally {
      setBusy(false)
    }
  }, [refreshConfig, refreshStatus, runExclusive, showToast])

  const disconnect = useCallback(async (): Promise<void> => {
    setBusy(true)
    setSettingsError(null)
    try {
      const result = await request('bridge.disconnect')
      if (!result.ok) {
        setSettingsError(result.error ?? '断开失败。')
        showToast(result.error ?? '断开失败。', 'danger')
      } else {
        showToast('已断开连接。', 'success')
      }
      await refreshStatus()
    } catch (error) {
      const message = describeError(error)
      setSettingsError(message)
      showToast(message, 'danger')
    } finally {
      setBusy(false)
    }
  }, [refreshStatus, showToast])

  const performLeave = useCallback(
    (intent: LeaveIntent): void => {
      if (intent === 'connect') {
        void connect()
      } else if (intent === 'disconnect') {
        void disconnect()
      } else if (intent === 'reauthorize') {
        setSetupTab('qr')
        setSetupError(null)
        setView('setup')
      } else {
        setSetupTab('manual')
        setSetupError(null)
        setView('setup')
      }
    },
    [connect, disconnect]
  )

  /** Actions that leave the form ask first when a whitelist draft is dirty. */
  const guardLeave = useCallback(
    (intent: LeaveIntent): void => {
      if (textDirty) setPendingLeave(intent)
      else performLeave(intent)
    },
    [performLeave, textDirty]
  )

  const confirmLeaveSaving = useCallback(async (): Promise<void> => {
    const intent = pendingLeave
    if (!intent) return
    // The modal stays open (and busy) until the save, and for connect the
    // connection it triggers, has finished. connect() saves the whole draft
    // once with skipReconnect and then connects, so it needs no saveText().
    const saved = intent === 'connect' ? await connect() : await saveText()
    setPendingLeave(null)
    if (saved && intent !== 'connect') performLeave(intent)
  }, [connect, pendingLeave, performLeave, saveText])

  const confirmLeaveDiscarding = useCallback((): void => {
    const intent = pendingLeave
    if (!intent) return
    setPendingLeave(null)
    commitDraft(revertTextDraft(draftRef.current, configRef.current))
    performLeave(intent)
  }, [commitDraft, pendingLeave, performLeave])

  const busyAny = busy || savingText

  // Ctrl/Cmd+S saves only the whitelist text, and only while it has edits.
  hotkeyState.current = { textDirty, busy: busyAny, saveText }
  useEffect(() => {
    if (view !== 'settings') return
    const onKeyDown = (event: KeyboardEvent): void => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey) return
      if (event.key.toLowerCase() !== 's') return
      event.preventDefault()
      const latest = hotkeyState.current
      if (latest.textDirty && !latest.busy) void latest.saveText()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [view])

  const state = status?.state ?? 'disconnected'
  const connected = state === 'connected' || state === 'connecting'
  const topbarState = (
    <StatusPill tone={CONNECTION_TONE[state]} dot>
      {CONNECTION_LABEL[state]}
    </StatusPill>
  )

  return (
    <div class="app">
      <header class="topbar">
        <div class="brand">
          <span class="brand-icon">
            <BrandMark />
          </span>
          <span class="brand-name">Feishu Bridge Personal</span>
        </div>
        <div class="topbar-actions">
          {view === 'setup' ? (
            <>
              <button
                type="button"
                class="btn btn-sm"
                onClick={() => {
                  setSettingsTab(configured ? 'connect' : 'personal')
                  setView('settings')
                }}
              >
                {configured ? '返回设置' : '个人自 @'}
              </button>
              {topbarState}
            </>
          ) : null}
        </div>
      </header>

      <main class={`content ${view === 'settings' && textDirty ? 'has-save-bar' : ''}`}>
        {loading ? (
          <div class="stack">
            <Skeleton width="46%" height="26px" />
            <Skeleton width="100%" height="92px" />
            <Skeleton width="100%" height="180px" />
            <Skeleton width="82%" height="120px" />
          </div>
        ) : loadError ? (
          <div class="stack">
            <Alert>{loadError}</Alert>
            <button type="button" class="btn" onClick={() => void loadInitial()}>重试</button>
          </div>
        ) : view === 'setup' ? (
          <Setup
            config={config}
            status={status}
            draft={draft}
            onDraftChange={patchDraft}
            tab={setupTab}
            onTab={(tab) => {
              setSetupTab(tab)
              setSetupError(null)
            }}
            qrDomain={qrDomain}
            onQrDomain={setQrDomain}
            qr={qr}
            busy={busy || secretBusy}
            secretBusy={secretBusy}
            secretInput={secretInput}
            onSecretInput={setSecretInput}
            error={setupError}
            canOpenExternal={canOpenExternal}
            onStartQr={() => void startQr()}
            onCancelQr={() => void cancelQr()}
            onOpenAuthUrl={openAuthUrl}
            onSaveSecret={() => void saveSecret()}
            onClearSecret={() => setConfirmClear(true)}
            onSaveAndEnter={() => void saveAndEnter()}
            onOpenPersonal={() => {
              setSettingsTab('personal')
              setView('settings')
            }}
          />
        ) : (
          <Settings
            config={config}
            status={status}
            draft={draft}
            onDraftChange={patchDraft}
            onAutoSave={autoSave}
            onToggleMeetingExcluded={toggleMeetingExcluded}
            textDirty={textDirty}
            bots={bots}
            botsError={botsError}
            botsLoading={botsLoading}
            tab={settingsTab}
            onTab={setSettingsTab}
            busy={busy}
            authMethod={authMethod}
            error={settingsError}
            onConnect={() => guardLeave('connect')}
            onDisconnect={() => guardLeave('disconnect')}
            onRefreshBots={() => void refreshBots(true)}
            onReauthorize={() => guardLeave('reauthorize')}
            onManualSetup={() => guardLeave('manual')}
            onClearSecret={() => setConfirmClear(true)}
            onAllowRefused={allowRefused}
          />
        )}
      </main>

      {view === 'settings' && textDirty ? (
        <div class="save-bar" role="region" aria-label="未保存的设置更改">
          <div class="save-bar-inner">
            <span class="save-bar-text">
              设置有 {textDirtyGroups} 项未保存更改
            </span>
            <div class="save-bar-actions">
              <button type="button" class="btn btn-sm" disabled={busyAny} onClick={revertText}>
                撤销
              </button>
              <button
                type="button"
                class="btn btn-primary btn-sm"
                disabled={busyAny}
                onClick={() => void saveText()}
              >
                保存更改
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {pendingLeave ? (
        <Modal
          title="设置有未保存的更改"
          confirmLabel={
            pendingLeave === 'connect' && connected ? '保存并重连' : '保存并继续'
          }
          secondaryLabel="放弃更改并继续"
          busy={busyAny}
          onCancel={() => setPendingLeave(null)}
          onSecondary={confirmLeaveDiscarding}
          onConfirm={() => void confirmLeaveSaving()}
        >
          有 {textDirtyGroups} 项设置修改尚未保存。先保存这些更改，还是放弃它们继续？
        </Modal>
      ) : null}

      {confirmClear ? (
        <Modal
          title="清除 App Secret？"
          confirmLabel={busy ? '正在清除…' : '清除'}
          danger
          busy={busy}
          onCancel={() => setConfirmClear(false)}
          onConfirm={() => void clearSecret()}
        >
          密钥会从系统密钥库删除，Feishu 连接将无法继续使用。白名单、Bot 选择等其他配置会保留。
        </Modal>
      ) : null}

      {toast ? (
        <Toast text={toast.text} tone={toast.tone} lifted={view === 'settings' && textDirty} />
      ) : null}
    </div>
  )
}
