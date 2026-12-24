/** @jsxImportSource preact */
import type { JSX } from 'preact'
import type { ConfigView } from '../../protocol'
import { Card } from '../components'
import { DOMAIN_LABEL, type DraftConfig } from '../state'

export interface ApplicationTabProps {
  config: ConfigView
  draft: DraftConfig
  authMethod: string
  onReauthorize: () => void
  onManualSetup: () => void
  onClearSecret: () => void
}

export function ApplicationTab(props: ApplicationTabProps): JSX.Element {
  const { config, draft, authMethod, onReauthorize, onManualSetup, onClearSecret } = props
  return (
    <>
      <Card
        title="应用信息"
        description="更换飞书应用或更新凭据时，可重新扫码授权或切换为手动填写。"
      >
        <dl class="info-list">
          <div class="info-row">
            <dt>应用 ID</dt>
            <dd class="mono">{config.appId || draft.appId || '未配置'}</dd>
          </div>
          <div class="info-row">
            <dt>开放平台</dt>
            <dd>{DOMAIN_LABEL[config.domain]}</dd>
          </div>
          <div class="info-row">
            <dt>App Secret</dt>
            <dd>{config.hasSecret ? '已保存到系统密钥库' : '未保存'}</dd>
          </div>
          <div class="info-row">
            <dt>接入状态</dt>
            <dd>{authMethod}</dd>
          </div>
        </dl>

        <div class="divider" />

        <div class="actions">
          <button type="button" class="btn" onClick={onReauthorize}>
            重新授权
          </button>
          <button type="button" class="btn" onClick={onManualSetup}>
            手动填写
          </button>
        </div>
      </Card>

      <Card
        title="权限与事件"
        description="使用最小权限模板（7 项权限 · 1 项事件），不下载图片、文件或音视频内容。"
      >
        <p class="body-text">
          在开放平台确认应用已发布，并采用「长连接（WebSocket）」方式接收消息事件。扫码授权会尝试按模板预填权限；租户限制时可在开放平台手动补齐。
        </p>
        <details class="inline-details">
          <summary class="inline-details-summary">查看完整权限与事件清单</summary>
          <ul class="cmd-cheat-list">
            <li><code>im:message</code> / <code>im:message.p2p_msg:readonly</code> / <code>im:message.group_at_msg:readonly</code></li>
            <li><code>im:message:send_as_bot</code> / <code>im:message.reactions:write_only</code></li>
            <li><code>im:chat:readonly</code> / <code>im:chat.members:read</code></li>
            <li>订阅事件：<code>im.message.receive_v1</code>（长连接）</li>
          </ul>
        </details>
      </Card>

      <Card
        title="危险操作"
        description="清除 App Secret 会断开 Bot 连接，但会保留白名单、Bot 选择与个人自 @ 规则。"
        className="card-danger"
      >
        <div class="actions">
          <button
            type="button"
            class="btn btn-danger"
            disabled={!config.hasSecret}
            onClick={onClearSecret}
          >
            清除密钥
          </button>
        </div>
      </Card>
    </>
  )
}
