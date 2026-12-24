/** @jsxImportSource preact */
import { useState } from 'preact/hooks'
import type { JSX } from 'preact'
import type { ConfigView, LastRefused, StatusView } from '../../protocol'
import { Card, Chevron, EmptyState, Field, Switch } from '../components'
import { parseIdLines, type AutoSavePatch, type DraftConfig } from '../state'

export interface AccessTabProps {
  config: ConfigView
  status: StatusView | null
  draft: DraftConfig
  busy: boolean
  onDraftChange: (patch: Partial<DraftConfig>) => void
  onAutoSave: (patch: AutoSavePatch) => void
  onAllowRefused: (refused: LastRefused) => Promise<boolean>
}

function formatRelativeTime(at: number, now = Date.now()): string {
  if (!Number.isFinite(at) || at <= 0) return '时间未知'
  const seconds = Math.max(0, Math.round((now - at) / 1000))
  if (seconds < 60) return '刚刚'
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return `${minutes} 分钟前`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours} 小时前`
  const days = Math.round(hours / 24)
  if (days < 30) return `${days} 天前`
  return new Date(at).toLocaleDateString()
}

const REPLY_MODE_HINT: Record<DraftConfig['groupReplyMode'], string> = {
  'in-place': '直接在群聊原位置回复，群内成员可见。',
  thread: '按触发消息自动创建独立话题回复，保持群主屏整洁。',
  'owner-dm': '群内不加表情、不发进度卡、不回复；结果全部私聊触发者并附一键回群链接。'
}

export function AccessTab(props: AccessTabProps): JSX.Element {
  const { config, draft, onDraftChange, onAutoSave, status, onAllowRefused, busy } = props
  const [savingRefusedId, setSavingRefusedId] = useState<string | null>(null)
  const [inspectDisabledGroups, setInspectDisabledGroups] = useState(false)

  const dmCount = parseIdLines(draft.dmAllowlist).length
  const groupCount = parseIdLines(draft.groupAllowlist).length
  const groupSenderCount = parseIdLines(draft.groupSenderAllowlist).length
  const savedGroupCount = config.groupAllowlist.length
  const savedGroupSenderCount = config.groupSenderAllowlist.length
  const groupListDirty =
    parseIdLines(draft.groupAllowlist).join('\n') !== config.groupAllowlist.join('\n') ||
    parseIdLines(draft.groupSenderAllowlist).join('\n') !== config.groupSenderAllowlist.join('\n')

  const refused = status?.lastRefused ?? null
  const refusedList =
    refused?.kind === 'dm'
      ? config.dmAllowlist
      : refused?.kind === 'group-sender'
        ? config.groupSenderAllowlist
        : config.groupAllowlist
  const refusedPresent = refused ? refusedList.includes(refused.id) : false
  const refusedSaving = refused !== null && savingRefusedId === refused.id
  const refusedBadge =
    refused?.kind === 'dm' ? 'badge-accent' : refused?.kind === 'group-sender' ? 'badge-warn' : 'badge-neutral'
  const refusedKind =
    refused?.kind === 'dm' ? '发送者 open_id' : refused?.kind === 'group-sender' ? '群发送者 open_id' : '群 chat_id'
  const refusedTitle =
    refused?.kind === 'dm' ? '私聊 DM' : refused?.kind === 'group-sender' ? '群发送者' : '群聊'
  const refusedAddLabel =
    refused?.kind === 'dm'
      ? '立即加入 DM 名单'
      : refused?.kind === 'group-sender'
        ? '立即加入群发送者名单'
        : '立即加入群列表'

  const refusedCard = (
    <Card
      title="最近被拒绝的来源"
      description="默认拒绝时仅记录来源 ID，不记录任何消息正文。"
    >
      {refused ? (
        <div class="refused">
          <div class="refused-head">
            <span class={`badge ${refusedBadge}`}>{refusedTitle}</span>
            <span class="refused-kind">{refusedKind}</span>
            <span class="refused-time">{formatRelativeTime(refused.at)}</span>
          </div>
          <code class="refused-id">{refused.id}</code>
          <div class="actions">
            <button
              type="button"
              class="btn btn-sm btn-primary"
              disabled={refusedPresent || busy || refusedSaving}
              onClick={() => {
                if (refusedSaving) return
                setSavingRefusedId(refused.id)
                void onAllowRefused(refused).finally(() => setSavingRefusedId(null))
              }}
            >
              {refusedPresent ? '已在白名单' : refusedAddLabel}
            </button>
            <span class="field-hint">
              {(refused.kind === 'group' || refused.kind === 'group-sender') && !draft.groupsEnabled
                ? '点击立即生效；还需下方打开「允许群聊」。'
                : '点击立即生效，不影响其他未保存草稿。'}
            </span>
          </div>
        </div>
      ) : (
        <EmptyState
          title="暂无被拒绝的来源"
          hint="未授权账号或群聊发消息时，这里会出现其 open_id / chat_id 供一键放行。"
        />
      )}
    </Card>
  )

  return (
    <>
      {refused ? refusedCard : null}

      <Card
        title="私聊访问"
        description="默认拒绝未授权私聊；扫码授权会自动加入扫码人的 open_id。"
        actions={<span class="value-chip">{dmCount} 人</span>}
      >
        <Field
          label="DM 允许的 open_id"
          htmlFor="dm-allowlist"
          hint="每行一个，支持 # 注释；修改后点击底部「保存更改」生效。"
        >
          <textarea
            class="textarea"
            rows={3}
            id="dm-allowlist"
            value={draft.dmAllowlist}
            placeholder="ou_owner_example"
            onInput={(event) => onDraftChange({ dmAllowlist: event.currentTarget.value })}
          />
        </Field>
      </Card>

      <Card
        title="群聊访问"
        description="严格双白名单：必须同时命中群 chat_id 与群内发送者 open_id，且直接 @机器人（@所有人不算）。"
        actions={
          <span class="value-chip">
            {draft.groupsEnabled ? `${groupCount} 群 · ${groupSenderCount} 人` : '已关闭'}
          </span>
        }
      >
        <Switch
          checked={draft.groupsEnabled}
          onChange={(checked) => onAutoSave({ groupsEnabled: checked })}
          label="允许群聊"
          hint="立即生效；关闭后保留下方已填写的白名单，不会清空。"
        />

        {draft.groupsEnabled ? (
          <div class="readiness-row" aria-label="群聊触发条件状态">
            <span class="readiness-chip is-ok">✓ 已开启群聊</span>
            <span class={`readiness-chip ${groupCount > 0 ? 'is-ok' : 'is-missing'}`}>
              {groupCount > 0 ? `✓ 群名单 ${groupCount}` : '○ 缺少群 chat_id'}
            </span>
            <span class={`readiness-chip ${groupSenderCount > 0 ? 'is-ok' : 'is-missing'}`}>
              {groupSenderCount > 0 ? `✓ 发送者 ${groupSenderCount}` : '○ 缺少发送者'}
            </span>
            <span class="readiness-chip">需直接 @机器人</span>
          </div>
        ) : (
          <div class="collapsed-summary">
            <span class="field-hint">
              群聊已关闭（已保存 {savedGroupCount} 群、{savedGroupSenderCount} 发送者
              {groupListDirty ? '；含未保存草稿' : ''}）。
            </span>
            <button
              type="button"
              class="btn btn-sm"
              onClick={() => setInspectDisabledGroups((v) => !v)}
            >
              {inspectDisabledGroups ? '收起' : groupListDirty ? '查看草稿' : '查看已保存'}
            </button>
          </div>
        )}

        {draft.groupsEnabled || inspectDisabledGroups ? (
          <>
            <Field label="群 chat_id 白名单" htmlFor="group-allowlist" hint="每行一个；关闭群聊时只读。">
              <textarea
                class="textarea"
                rows={3}
                id="group-allowlist"
                value={draft.groupAllowlist}
                placeholder="oc_group_example"
                disabled={!draft.groupsEnabled}
                onInput={(event) => onDraftChange({ groupAllowlist: event.currentTarget.value })}
              />
            </Field>

            <Field
              label="群内发送者 open_id 白名单（必填）"
              htmlFor="group-senders"
              hint="留空表示群内无人可触发 Bot，单靠群白名单不会放行整群。"
            >
              <textarea
                class="textarea"
                rows={3}
                id="group-senders"
                value={draft.groupSenderAllowlist}
                placeholder="ou_owner_example"
                disabled={!draft.groupsEnabled}
                onInput={(event) =>
                  onDraftChange({ groupSenderAllowlist: event.currentTarget.value })
                }
              />
            </Field>

            <Field
              label="群触发后的回复位置"
              htmlFor="group-reply"
              hint={REPLY_MODE_HINT[draft.groupReplyMode]}
            >
              <div class="select-wrap">
                <select
                  class="select"
                  id="group-reply"
                  value={draft.groupReplyMode}
                  disabled={!draft.groupsEnabled || busy}
                  onChange={(event) =>
                    onAutoSave({
                      groupReplyMode:
                        event.currentTarget.value as DraftConfig['groupReplyMode']
                    })
                  }
                >
                  <option value="in-place">群内回复</option>
                  <option value="thread">话题回复</option>
                  <option value="owner-dm">仅私聊发送者</option>
                </select>
                <Chevron />
              </div>
            </Field>
          </>
        ) : null}
      </Card>

      {!refused ? refusedCard : null}
    </>
  )
}
