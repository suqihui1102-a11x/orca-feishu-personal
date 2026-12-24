/** @jsxImportSource preact */
import { useState } from 'preact/hooks'
import type { JSX } from 'preact'
import type { PersonalChatRule } from '../../config'
import type { StatusView } from '../../protocol'
import { Alert, Card, Chevron, EmptyState, Field, Switch } from '../components'
import { validPollInterval, type DraftConfig } from '../state'

export interface PersonalTabProps {
  draft: DraftConfig
  status: StatusView | null
  onDraftChange: (patch: Partial<DraftConfig>) => void
}

const REPLY_AS_LABEL: Record<PersonalChatRule['replyAs'], string> = {
  bot: 'Bot 话题',
  'owner-dm': '仅私聊我',
  user: '本人话题'
}

const FOLLOWUP_LABEL: Record<NonNullable<PersonalChatRule['followUp']>, string> = {
  owner: '自动续聊',
  explicit: '每次需 @'
}

const REPLY_AS_HINT: Record<PersonalChatRule['replyAs'], string> = {
  bot: '使用飞书应用 Bot 身份回复到绑定话题，需连接 Bot 应用。',
  'owner-dm': '仅私聊回复给 Owner 本人并附回群链接，群内完全静默。',
  user: '以本机 lark-cli 本人身份回复话题（需 im:message.send_as_user），可独立于 Bot 应用运行。'
}

export function PersonalTab({ draft, status, onDraftChange }: PersonalTabProps): JSX.Element {
  const rules = draft.personalChats
  const validInterval = validPollInterval(draft.personalPollIntervalSec)
  const [expandedSet, setExpandedSet] = useState<Set<number>>(() => {
    const initial = new Set<number>()
    if (rules.length <= 1 && rules.length > 0) initial.add(0)
    rules.forEach((r, idx) => {
      if (!r.chatId.trim()) initial.add(idx)
    })
    return initial
  })

  const setRules = (next: PersonalChatRule[]) => onDraftChange({ personalChats: next })
  const update = (i: number, patch: Partial<PersonalChatRule>) =>
    setRules(rules.map((r, j) => (j === i ? { ...r, ...patch } : r)))

  const toggleRule = (index: number) => {
    setExpandedSet((prev) => {
      const next = new Set(prev)
      if (next.has(index)) next.delete(index)
      else next.add(index)
      return next
    })
  }

  const addRule = () => {
    const nextIndex = rules.length
    setRules([...rules, { chatId: '', chatType: 'group', replyAs: 'bot', followUp: 'owner' }])
    setExpandedSet((prev) => {
      const next = new Set(prev)
      next.add(nextIndex)
      return next
    })
  }

  const removeRule = (index: number) => {
    setRules(rules.filter((_, j) => j !== index))
    setExpandedSet((prev) => {
      const next = new Set<number>()
      for (const idx of prev) {
        if (idx < index) next.add(idx)
        else if (idx > index) next.add(idx - 1)
      }
      return next
    })
  }

  return (
    <>
      <Card
        title="个人自 @（lark-cli）"
        description="通过本机用户授权监听白名单会话中本人发出的消息；本页所有修改点击底部「保存更改」生效。"
      >
        {status?.pollerError ? <Alert>轮询异常：{status.pollerError}</Alert> : null}

        <Switch
          checked={draft.personalSelfAtEnabled}
          onChange={(personalSelfAtEnabled) => onDraftChange({ personalSelfAtEnabled })}
          label="启用个人自 @ 轮询"
          hint="与飞书应用连接相互独立，请先在「连接」页选好默认主 Bot。"
        />

        <div class="divider" />

        <Field
          label="Owner open_id"
          htmlFor="personal-owner"
          hint="同时用于验证 /meet、/chats、/use 个人隐私命令权限（关闭轮询时也可独立填写）。"
        >
          <input
            id="personal-owner"
            class="input mono"
            aria-label="Owner open_id"
            value={draft.ownerOpenId}
            placeholder="ou_owner_example"
            onInput={(e) => onDraftChange({ ownerOpenId: e.currentTarget.value })}
          />
        </Field>

        <Field
          label="轮询间隔（秒）"
          htmlFor="personal-interval"
          hint="支持 5–120 秒，空闲时自动退避降低频率。"
        >
          <input
            id="personal-interval"
            class="input personal-interval-input"
            type="number"
            min="5"
            max="120"
            value={Number.isNaN(draft.personalPollIntervalSec) ? '' : draft.personalPollIntervalSec}
            aria-invalid={!validInterval}
            onInput={(e) =>
              onDraftChange({ personalPollIntervalSec: e.currentTarget.valueAsNumber })
            }
          />
          {!validInterval ? <Alert>轮询间隔请填写 5–120 之间的整数。</Alert> : null}
        </Field>
      </Card>

      <Card
        title="会话白名单"
        description="按 chat_id 逐条配置监听范围与回复身份。"
        actions={
          <button type="button" class="btn btn-sm" onClick={addRule}>
            添加会话
          </button>
        }
      >
        {!rules.length ? (
          <EmptyState
            title="尚未监听任何会话"
            hint="点击右上角「添加会话」，按 chat_id 逐条配置触发与回复方式。"
          />
        ) : (
          <div class="stack-sm">
            {rules.map((rule, i) => {
              const isOpen = expandedSet.has(i)
              const typeLabel = rule.chatType === 'p2p' ? '私聊' : '群聊'
              const followLabel = FOLLOWUP_LABEL[rule.followUp ?? 'owner']
              return (
                <div class="personal-rule" key={i}>
                  <div class="personal-rule-head">
                    <button
                      type="button"
                      class="personal-rule-toggle"
                      aria-expanded={isOpen}
                      onClick={() => toggleRule(i)}
                    >
                      <span class={`personal-rule-caret ${isOpen ? 'is-open' : ''}`}>▸</span>
                      <span class="personal-rule-summary">
                        <span class="personal-rule-title">
                          {rule.chatId.trim() || `会话 ${i + 1}（未填写）`}
                        </span>
                        <span class="personal-rule-meta">
                          {typeLabel} · {REPLY_AS_LABEL[rule.replyAs]} · {followLabel}
                        </span>
                      </span>
                    </button>
                    <button
                      class="btn btn-sm personal-rule-remove"
                      type="button"
                      onClick={() => removeRule(i)}
                    >
                      移除
                    </button>
                  </div>

                  {isOpen ? (
                    <div class="personal-rule-body">
                      <Field label="会话 chat_id" htmlFor={`personal-chat-${i}`}>
                        <input
                          id={`personal-chat-${i}`}
                          class="input mono"
                          aria-label="chat_id"
                          value={rule.chatId}
                          placeholder="oc_group_example"
                          onInput={(e) => update(i, { chatId: e.currentTarget.value })}
                        />
                      </Field>
                      <div class="personal-options">
                        <Field label="会话类型" htmlFor={`personal-type-${i}`}>
                          <div class="select-wrap">
                            <select
                              id={`personal-type-${i}`}
                              class="select"
                              aria-label="会话类型"
                              value={rule.chatType}
                              onChange={(e) =>
                                update(i, {
                                  chatType: e.currentTarget.value as PersonalChatRule['chatType']
                                })
                              }
                            >
                              <option value="group">群聊</option>
                              <option value="p2p">私聊</option>
                            </select>
                            <Chevron />
                          </div>
                        </Field>
                        <Field label="回复身份" htmlFor={`personal-reply-${i}`}>
                          <div class="select-wrap">
                            <select
                              id={`personal-reply-${i}`}
                              class="select"
                              aria-label="回复身份"
                              value={rule.replyAs}
                              onChange={(e) =>
                                update(i, {
                                  replyAs: e.currentTarget.value as PersonalChatRule['replyAs']
                                })
                              }
                            >
                              <option value="bot">Bot 话题</option>
                              <option value="owner-dm">仅私聊我</option>
                              <option value="user">本人话题</option>
                            </select>
                            <Chevron />
                          </div>
                        </Field>
                        <Field label="话题续聊" htmlFor={`personal-followup-${i}`}>
                          <div class="select-wrap">
                            <select
                              id={`personal-followup-${i}`}
                              class="select"
                              aria-label="话题续聊"
                              value={rule.followUp ?? 'owner'}
                              onChange={(e) =>
                                update(i, {
                                  followUp: e.currentTarget.value as PersonalChatRule['followUp']
                                })
                              }
                            >
                              <option value="owner">话题内自动续聊</option>
                              <option value="explicit">每次需 @</option>
                            </select>
                            <Chevron />
                          </div>
                        </Field>
                      </div>
                      <p class="field-hint">{REPLY_AS_HINT[rule.replyAs]}</p>
                      {rule.chatType === 'p2p' ? (
                        <Field
                          label="私聊前缀（可选）"
                          htmlFor={`personal-prefix-${i}`}
                          hint="末尾空格会保留，用于区分普通自聊与触发指令。"
                        >
                          <input
                            id={`personal-prefix-${i}`}
                            class="input"
                            aria-label="私聊前缀"
                            placeholder="/orca "
                            value={rule.p2pPrefix ?? ''}
                            onInput={(e) => update(i, { p2pPrefix: e.currentTarget.value })}
                          />
                        </Field>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              )
            })}
          </div>
        )}
      </Card>
    </>
  )
}
