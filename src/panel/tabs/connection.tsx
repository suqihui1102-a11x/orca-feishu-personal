/** @jsxImportSource preact */
import { useMemo } from 'preact/hooks'
import type { JSX } from 'preact'
import { MAX_ROUTABLE_BOTS, REPLY_TIMEOUT_MINUTES, toggleBotName } from '../../config'
import type { BotView } from '../../protocol'
import { Alert, Card, Chevron, Switch, TogglePill } from '../components'
import type { AutoSavePatch, DraftConfig } from '../state'

export interface ConnectionTabProps {
  draft: DraftConfig
  bots: BotView[]
  botsError: string | null
  botsLoading: boolean
  busy: boolean
  onDraftChange: (patch: Partial<DraftConfig>) => void
  onAutoSave: (patch: AutoSavePatch) => void
  onToggleMeetingExcluded: (botName: string, excluded: boolean) => void
  onRefreshBots: () => void
}

function botOptions(bots: BotView[], current: string): { value: string; label: string }[] {
  const options = bots.map((bot) => ({
    value: bot.name,
    label: bot.paused ? `${bot.name}（已暂停）` : bot.name
  }))
  if (current && !options.some((option) => option.value === current)) {
    options.unshift({ value: current, label: `${current}（当前配置）` })
  }
  return options
}

interface MatrixRow {
  key: string
  name: string
  hint: string
  discovered: boolean
  paused: boolean
  routable: boolean
  meetingExcluded: boolean
}

export function ConnectionTab(props: ConnectionTabProps): JSX.Element {
  const {
    draft,
    bots,
    botsError,
    botsLoading,
    busy,
    onDraftChange,
    onAutoSave,
    onToggleMeetingExcluded,
    onRefreshBots
  } = props

  const options = useMemo(() => botOptions(bots, draft.botName), [bots, draft.botName])

  const matrixRows = useMemo<MatrixRow[]>(() => {
    const routableSet = new Set(draft.routableBots.map((n) => n.toLowerCase()))
    const excludedSet = new Set(draft.meetingExcludedBots.map((n) => n.toLowerCase()))
    const discoveredLower = new Set(bots.map((b) => b.name.toLowerCase()))

    const rows: MatrixRow[] = bots.map((bot) => {
      const lower = bot.name.toLowerCase()
      return {
        key: bot.id || bot.name,
        name: bot.name,
        hint: bot.paused ? '已暂停' : bot.agent || 'Orca Bot',
        discovered: true,
        paused: bot.paused,
        routable: routableSet.has(lower),
        meetingExcluded: excludedSet.has(lower)
      }
    })

    for (const savedName of draft.meetingExcludedBots) {
      const lower = savedName.toLowerCase()
      if (discoveredLower.has(lower)) continue
      rows.push({
        key: `saved-${savedName}`,
        name: savedName,
        hint: '离线 · 已保存',
        discovered: false,
        paused: false,
        routable: routableSet.has(lower),
        meetingExcluded: true
      })
    }
    return rows
  }, [bots, draft.routableBots, draft.meetingExcludedBots])

  const routingAtLimit = draft.routableBots.length >= MAX_ROUTABLE_BOTS

  return (
    <>
      <Card
        title="默认路由"
        actions={
          <button
            type="button"
            class="btn btn-sm"
            disabled={busy || botsLoading}
            onClick={onRefreshBots}
          >
            {botsLoading ? '刷新中…' : '刷新 Bot 列表'}
          </button>
        }
      >
        <div class="inline-setting-row">
          <div class="inline-setting-text">
            <label class="inline-setting-label" htmlFor="target-bot">
              默认主 Bot
            </label>
            <span class="field-hint">未指定 /BotName 时由此 Bot 处理</span>
          </div>
          <div class="select-wrap inline-setting-select">
            <select
              class="select select-compact"
              id="target-bot"
              value={draft.botName}
              disabled={busy}
              onChange={(event) => onAutoSave({ botName: event.currentTarget.value })}
            >
              {draft.botName === '' ? (
                <option value="" disabled>
                  选择一个 Orca Bot
                </option>
              ) : null}
              {options.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            <Chevron />
          </div>
        </div>
        {botsError ? <Alert tone="warning">读取 Bot 列表失败：{botsError}</Alert> : null}
      </Card>

      <Card
        title="Bot 权限矩阵"
        description="统一管理每个 Bot 的 /BotName 多路由授权与 /meet 会议上下文隔离；两项相互独立。"
        actions={
          <span class="value-chip">
            路由 {draft.routableBots.length}/{MAX_ROUTABLE_BOTS} · 隔离 {draft.meetingExcludedBots.length}
          </span>
        }
      >
        {matrixRows.length === 0 ? (
          <p class="field-hint">
            先刷新 Bot 列表。列表为空时无法勾选；已保存的路由与隔离名单会保留。
          </p>
        ) : (
          <div class="bot-matrix" role="group" aria-label="Bot 权限矩阵">
            <div class="bot-matrix-head" aria-hidden="true">
              <span>Bot</span>
              <span>允许路由</span>
              <span>隔离会议</span>
            </div>
            {matrixRows.map((row) => {
              const isPrimary =
                draft.botName.trim() !== '' &&
                row.name.toLowerCase() === draft.botName.trim().toLowerCase()
              return (
                <div class="bot-matrix-row" key={row.key}>
                  <div class="bot-matrix-info">
                    <span class="bot-matrix-name">
                      {row.name}
                      {isPrimary ? <span class="badge badge-accent">主</span> : null}
                    </span>
                    <span class="bot-matrix-hint">{row.hint}</span>
                  </div>
                  <div class="bot-matrix-controls">
                    <div
                      class={`matrix-toggle ${!row.discovered || (isPrimary && !row.routable) ? 'is-disabled' : ''}`}
                      title={
                        isPrimary && !row.routable
                          ? '当前主 Bot 默认支持显式 /BotName 路由，无需占用多路由名额'
                          : !row.discovered
                            ? '未在本地发现该 Bot，无法修改路由授权'
                            : '允许通过 /BotName 指定路由到该 Bot'
                      }
                    >
                      <span class="matrix-toggle-label">路由</span>
                      <TogglePill
                        checked={isPrimary ? true : row.routable}
                        disabled={
                          busy ||
                          !row.discovered ||
                          (isPrimary && !row.routable) ||
                          (!row.routable && routingAtLimit)
                        }
                        ariaLabel={
                          isPrimary && !row.routable
                            ? `${row.name} 主 Bot 默认允许路由`
                            : `${row.name} 允许路由`
                        }
                        onChange={(checked) => {
                          const next = toggleBotName(draft.routableBots, row.name, checked)
                          onAutoSave({ routableBots: next })
                        }}
                      />
                    </div>
                    <div
                      class="matrix-toggle"
                      title="开启后禁止通过 /meet 向该 Bot 注入会议转写、聊天与共享文档"
                    >
                      <span class="matrix-toggle-label">隔会</span>
                      <TogglePill
                        checked={row.meetingExcluded}
                        disabled={busy}
                        tone="amber"
                        ariaLabel={`${row.name} 隔离会议`}
                        onChange={(checked) => onToggleMeetingExcluded(row.name, checked)}
                      />
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}
        {routingAtLimit ? (
          <p class="field-hint">
            多 Bot 路由最多勾选 {MAX_ROUTABLE_BOTS} 个，请先取消一项再添加（会议隔离不限数量）。
          </p>
        ) : null}

        <details class="inline-details">
          <summary class="inline-details-summary">查看飞书内置命令速查</summary>
          <ul class="cmd-cheat-list">
            <li><code>/new [问题]</code> — 重置当前会话映射（可直接跟新问题）</li>
            <li><code>/meet [问题]</code> — 查当前活跃会议，或带实时字幕与共享文档提问</li>
            <li><code>/meet /Bot 需求</code> — 带会议上下文一键派给指定 Bot 新会话处理</li>
            <li><code>/chats [Bot]</code> · <code>/use 序号</code> — 查看并切换个人私聊历史/桌面会话</li>
            <li><code>/status [Bot]</code> — 查看当前绑定会话与活跃会议概览</li>
          </ul>
        </details>
      </Card>

      <Card
        title="回复与反馈体验"
        description="控制每条消息的最长等待时长、处理中表情与进度卡片。所有更改自动保存。"
      >
        <div class="setting-block">
          <div class="setting-block-head">
            <span class="field-label">回复最长等待</span>
            <span class="value-chip">{draft.replyTimeoutMinutes} 分钟</span>
          </div>
          <input
            class="range"
            type="range"
            min={REPLY_TIMEOUT_MINUTES.min}
            max={REPLY_TIMEOUT_MINUTES.max}
            step={1}
            value={draft.replyTimeoutMinutes}
            aria-label="最长等待分钟数"
            onInput={(event) =>
              onDraftChange({ replyTimeoutMinutes: Number(event.currentTarget.value) })
            }
            onChange={(event) =>
              onAutoSave({ replyTimeoutMinutes: Number(event.currentTarget.value) })
            }
          />
          <div class="range-scale">
            <span>{REPLY_TIMEOUT_MINUTES.min} 分钟</span>
            <span>默认 {REPLY_TIMEOUT_MINUTES.default} 分钟 · 超时不取消 Orca 回合</span>
            <span>{REPLY_TIMEOUT_MINUTES.max} 分钟</span>
          </div>
        </div>

        <div class="divider" />

        <Switch
          checked={draft.onItReaction}
          onChange={(checked) => onAutoSave({ onItReaction: checked })}
          label="处理时添加状态表情（OnIt）"
          hint="完成后自动移除；不支持 OnIt 时自动回退 EYES / THUMBSUP。群聊选「仅私聊发送者」时不加表情。"
        />

        <div class="divider" />

        <Switch
          checked={draft.showProgress}
          onChange={(checked) => onAutoSave({ showProgress: checked })}
          label="同步处理过程（原地更新进度卡）"
          hint="群聊只发基础卡（状态与工具名）；思考摘要与命令详情仅私聊发给 DM 白名单成员并脱敏。"
        />
      </Card>
    </>
  )
}
