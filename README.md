<div align="center">

<img src="assets/icon.png" alt="Feishu Bridge Personal Icon" width="112" height="112" />

<h1>Feishu Bridge Personal</h1>

<p>
  <strong>飞书 / Lark 消息 ⇄ 本机 Orca Bot 安全桥接插件</strong><br />
  严格话题隔离 · 白名单个人自 <code>@</code> · 多 Bot 路由 · 最小权限零遥测
</p>

<p>
  <a href="https://github.com/suqihui1102-a11x/orca-feishu-personal/actions/workflows/ci.yml">
    <img src="https://img.shields.io/github/actions/workflow/status/suqihui1102-a11x/orca-feishu-personal/ci.yml?branch=main&style=flat-square&label=CI&color=2dd4bf" alt="CI Status" />
  </a>
  <a href="https://github.com/suqihui1102-a11x/orca-feishu-personal/actions/workflows/security.yml">
    <img src="https://img.shields.io/github/actions/workflow/status/suqihui1102-a11x/orca-feishu-personal/security.yml?branch=main&style=flat-square&label=Security&color=38bdf8" alt="Security Status" />
  </a>
  <img src="https://img.shields.io/badge/version-v0.5.0-0ea5e9?style=flat-square" alt="Version v0.5.0" />
  <img src="https://img.shields.io/badge/Orca-%3E%3D1.4.274-1e293b?style=flat-square" alt="Orca >=1.4.274" />
  <img src="https://img.shields.io/badge/capabilities-secrets%3Aown%20%7C%20storage%3Aown-14b8a6?style=flat-square" alt="Minimal Capabilities" />
  <a href="LICENSE">
    <img src="https://img.shields.io/badge/license-MIT-64748b?style=flat-square" alt="MIT License" />
  </a>
</p>

<p>
  <a href="#核心特性">核心特性</a> ·
  <a href="#系统架构">系统架构</a> ·
  <a href="#快速开始">快速开始</a> ·
  <a href="#个人自-可选默认关闭">个人自 @</a> ·
  <a href="#话题隔离与多-bot-路由">话题与路由</a> ·
  <a href="#安全模型">安全模型</a> ·
  <a href="#构建测试与排错">构建与排错</a>
</p>

<br />

<img src="assets/cover.webp" alt="Feishu Bridge Personal Cover" width="100%" />

</div>

<br />

> **非官方插件声明**：本项目与飞书 / Lark 无隶属关系，基于 [williamscohen/orca-feishu-plugin v0.3.2](https://github.com/williamscohen/orca-feishu-plugin) 演进并沿用 [MIT 许可](LICENSE)。个人版使用独立插件 ID **`feishu-bridge-personal`**、独立存储与系统密钥库条目，仅申请 `secrets:own` 与 `storage:own`。**请勿让原版与个人版同时监听同一飞书应用与群聊**，以免事件被拆分或重复处理。

---

## 核心特性

| 能力模块 | 关键设计 |
| :--- | :--- |
| **🧵 严格话题隔离** | 群聊支持 `thread` 模式，按 `(appId, chatId, rootMessageId)` 独立绑定 Orca 会话与串行队列；禁用 SDK 跨话题消息批合并，根消息撤回即中止，绝不越界漏发至群主时间线。 |
| **🔀 双入口协同驱动** | 同时支持 **Bot WS 长连接**（无需 Webhook / 公网回调 / MCP）与可选的 **个人自 `@` 轮询**（`lark-cli --as user`），共用统一 Bridge、去重表与防循环锁，断开 Bot WS 不影响个人轮询。 |
| **🎯 三通道精准回传** | 按会话灵活选择 **Bot 话题 (`bot`)**、**无打扰私聊回群 (`owner-dm`)** 或 **本人身份话题 (`user`)**；建好话题后默认支持 Owner 话题内直聊自动续接，自动忽略其他成员插话。 |
| **🤖 多 Bot 路由与会话命令** | 主 Bot 默认接管，白名单勾选后支持 `/<BotName> <需求>` 定向触发；内置 `/new` 重置、`/status` 脱敏查状态、私聊专属 `/chats` 与 `/use <序号>` 一键切换会话，命令回复支持结构化飞书交互卡片与纯文本降级；私聊跨日或长轮次附轻提醒。 |
| **🎙️ 飞书进行中会议副驾驶** | 私聊支持 `/meet` 基于 `lark-cli --as user` 零 Token 查活跃会议、按 `meeting_id` 独立隔离上下文并增量注入实时转写/共享文档问答，支持 `/meet /<Bot> <任务>` 一键 `--chat new` 派活；通过 `meetingExcludedBots` 阻止指定隔离 Bot 接触会议内容。 |
| **🛡️ 企业级安全默认** | 默认拒绝、严格双层群白名单（群 `chat_id` + 群发送者 `open_id`，空名单 = 无人可驱动）、App Secret 仅存 OS 密钥库、自动合并系统根证书（不关闭 TLS 校验）、零遥测、引用/合并转发与会议上下文均在不可信边界内脱敏展开。 |

### 双入口与回复策略一览

| 入口 | 谁能触发 | 回复去向 | 凭据要求 |
| :--- | :--- | :--- | :--- |
| **Bot WS 私聊** | DM `open_id` 白名单成员 | Bot 在原私聊引用回复 | 飞书自建应用（扫码 / 手动） |
| **Bot WS 群聊** | 同时命中群 `chat_id` 与发送者 `open_id` 白名单，且直接 `@机器人` | 按群回复模式选择 `thread` / `owner-dm` / `in-place` | 飞书自建应用（长连接） |
| **个人自 `@`** *(默认关闭)* | 个人白名单会话内仅 **Owner 本人**（结构化自 `@` 或私聊前缀） | 按会话规则独立选择 `bot` / `owner-dm` / `user` | 本机已登录的 `lark-cli`（仅 `user` 通道可免 Bot 凭据） |

---

## 系统架构

<p align="center">
  <img src="assets/architecture.svg" alt="Feishu Bridge Personal Architecture" width="100%" />
</p>

### 端到端消息链路

1. **入站标准化与去重**：Bot WS（已通过 `maxMessages: 1` 关闭跨话题聚合）或 User Poller（`lark-cli --as user`）进入统一策略门禁，通过持久化 `inbox` / `outbox` 与内存 `Deduper` 双重去重；WS 消息若撞上同话题发送 `pending` 窗口会暂存并在回执落盘后自动重入准入，不再静默丢弃。
2. **话题映射与并发控制**：普通模式按 `(chatId, bot)` 映射，话题模式按 `(appId, chatId, rootMessageId)` 独立映射并支持 `thread_id` 反查；同一话题内串行排队、不同话题并发等待，同一 Bot 建聊与发现通过互斥锁串行化。
3. **安全引用展开**：仅按需展开当前消息直接引用的 `parent_id` 或 `merge_forward`（上限 3 层嵌套 / 50 条 / 每条 500 字 / 总计 6000 字 / 8 秒超时），发送者匿名化为 `Owner` / `Bot` / `User N`，包裹在 `<<<REFERENCE_CONTEXT ... REFERENCE_CONTEXT>>>` 不可信边界中，不申请 `im:resource`、不下载图片或文件。
4. **本地 Handoff 与精确归属**：通过权限为 `0600` 的临时文件执行 `orca orchestration send --from plugin:feishu-bridge-personal --type handoff`（用完即删）；新会话使用带 10 位随机标记的标题（遵循 Orca 80 UTF-16 单元预算）严格匹配发现，并轮询 `orca agent read`（前 10 秒间隔 1 秒，10–60 秒间隔 1.5 秒，之后间隔 2 秒；连续两次读取失败才复核会话存活），依据正文前缀 + 唯一 `[ref: <message_id>]` 精确归属本轮最终 `assistant` 回复（不依赖易为空的 `lastSaid` 预览）。
5. **严格回传与分段幂等**：去除 ANSI 后按 4000 字符（代码围栏安全闭合并重开）分段发送；话题模式逐段带可复现 UUID 直调回复接口，已拿到外部成功回执时本地存储异常只记日志绝不二次重发。

---

## 快速开始

### 前置条件

- **Orca** `>= 1.4.274`，本机 `PATH` 可找到 `orca` CLI（Linux 优先识别 `orca-ide`，也可通过 `ORCA_CLI_COMMAND` 指定路径）。
- 如需开启可选的「个人自 `@`」或 `/meet` 会中副驾驶：本机 `PATH` 需可找到已完成用户态授权的 `lark-cli`。

### 1. 安装 / 加载插件

#### 方式 A：CLI 开发文件夹加载（推荐本地测试与二次开发）

```sh
git clone https://github.com/suqihui1102-a11x/orca-feishu-personal.git
cd orca-feishu-personal
npm ci
npm run build
orca plugin dev load .
# 首次加载会输出所需权限（secrets:own / storage:own）与指纹，按提示批准：
orca plugin dev reload . --approve <fingerprint>
```

#### 方式 B：通过 Orca 客户端界面加载

打开 **Orca → Settings → Plugins → Development folders…**，添加本仓库目录，审阅权限（`trusted-worker`、`secrets:own`、`storage:own`）并启用。

> [!TIP]
> 仓库已提交可复现构建的 `dist/` 产物，克隆后可直接加载；若只使用个人版，请先在 Orca 插件列表停用上游原版 `williamscohen.feishu-bridge`。

### 2. 接入飞书 / Lark 应用

打开 Orca 右侧栏 **Feishu Personal** 面板（或在 Orca 中新建 `.feishu-bridge-personal` 文件打开**宽屏主标签页视图**，双入口实时同步同一份配置）：

- **一键扫码授权（推荐）**：在「一键授权」标签选择 **飞书（中国）** 或 **Lark（国际版）** → 点击 **生成授权链接** → 手机扫码确认。应用以最小权限模板（`preset: false`，应用名 `Feishu Bridge Personal`）创建，App Secret 直接写入系统密钥库，扫码人 `open_id` 自动加入 DM 与群发送者白名单。
  - *注意*：`addons` 预填权限依赖平台灰度，创建后请到开放平台核对权限，并手动将事件订阅方式设为 **「使用长连接接收事件」**。
- **手动填写凭据（Fallback）**：如租户限制一键建应用，可展开下方步骤手动创建应用并在面板切至「手动填写」。

<details>
<summary><strong>展开：手动创建飞书企业自建应用步骤</strong></summary>

1. 前往 [飞书开放平台](https://open.feishu.cn/app)（或 Lark Open Platform）创建 **企业自建应用**。
2. **添加应用能力** → 启用 **机器人**。
3. **权限管理** 勾选最小权限集（不申请 `im:resource`）：
   - `im:message:send_as_bot`（必需：以机器人身份发消息）
   - `im:message.p2p_msg:readonly`（必需：接收单聊消息）
   - `im:message.group_at_msg:readonly`（必需：接收群内 `@机器人` 消息）
   - `im:message.reactions:write_only`（可选：添加/精确移除 `OnIt` 表情）
   - `im:chat:readonly`、`im:chat.members:read`（推荐：解析群名与发送者显示名）
4. **事件与回调 → 事件配置**：
   - 订阅方式选择 **使用长连接接收事件**（无需公网 URL）。
   - 添加事件 `im.message.receive_v1`。
5. **版本管理与发布**：创建版本并发布，将机器人拉入目标群或直接私聊。

> 同一飞书应用只能有一个长连接消费者，切勿同时用其他客户端连接同一个 App ID，否则飞书会随机分流事件导致丢消息。

</details>

### 3. 选择 Bot、配置白名单并连接

1. 在「连接」页点击 **刷新 Bot 列表** 并选定主 **Orca Bot**（可选勾选最多 20 个可路由 Bot）。
2. 在「访问控制」页配置 **DM 允许的 `open_id`**；若开启群聊，需同时填写 **群 `chat_id` 白名单** 和 **群内发送者 `open_id` 白名单**（严格模式：留空 = 群里无人可驱动），并按需选择群回复模式（推荐 **`话题回复 (thread)`**）。
3. **快速获取 `open_id` / `chat_id`**：直接给机器人发一条消息，被默认拒绝后，面板 **「最近被拒绝的来源」** 会记录其 ID（不含正文），点击 **立即加入** 即可一键生效。
4. 点击顶部 **连接**，状态栏变为 **Feishu 已连接** 即可使用（点击状态栏可快速重连，悬停查看 Bot WS 与 User Poller 实时状态）。

---

## 个人自 `@`（可选，默认关闭）

适合希望在白名单群（包括**没有拉入机器人的群**）里通过 **`@你自己`** 直接唤起本机 Orca Bot 的个人工作流。

### 启用步骤

1. **核对本机用户授权**：确保 worker 所在 `PATH` 可执行 `lark-cli`，并已用本人账号完成登录。可在本机运行 `lark-cli auth status --json` 确认登录态与 `open_id`（切勿将输出粘贴至仓库）。
2. **进入个人配置页**：从首次接入页右上角点 **「个人自 `@`」**，或在设置中切到同名标签；先在「连接」页选定默认 Orca Bot（仅使用 `user` 本人话题可不配置 Bot 凭据，`bot` 与 `owner-dm` 需 Bot 应用可用）。
3. **配置规则并保存**：填写 Owner `open_id`、轮询间隔（5–120 秒整数，默认 8 秒，连续空闲降频至 ≥25 秒，遇限流指数退避）、逐条添加会话白名单规则并开启总开关，点底部 **保存更改**（或 `Ctrl/Cmd+S`）。
4. **触发方式**：在白名单群中从飞书提及菜单选中自己再输入需求（例如 `@你自己 /ReviewBot 总结这段代码`）；手打纯文本姓名、他人 `@你` 或单独 `@所有人` 均不会触发。白名单私聊支持配置可选前缀（如 `/orca `，末尾空格保留为命令边界）。

### 回复通道与防循环机制

```json
{
  "ownerOpenId": "ou_owner_example",
  "personalSelfAtEnabled": true,
  "personalPollIntervalSec": 8,
  "personalChats": [
    { "chatId": "oc_group_example", "chatType": "group", "replyAs": "bot", "followUp": "owner" },
    { "chatId": "oc_quiet_group_example", "chatType": "group", "replyAs": "owner-dm", "followUp": "explicit" },
    { "chatId": "oc_dm_example", "chatType": "p2p", "replyAs": "user", "followUp": "owner", "p2pPrefix": "/orca " }
  ]
}
```

| 字段 / 选项 | 行为说明 |
| :--- | :--- |
| `replyAs: "bot"` | 由已连接的飞书 Bot 在你的自 `@` 消息下创建话题并回复；支持进度卡与 `OnIt` 表情，**零额外用户发送权限**。 |
| `replyAs: "owner-dm"` | 群内完全静默（不回复、不建话题、不加表情），结果私聊发给 Owner 并附 **一键回群 AppLink**；适合无机器人的外部/大群。 |
| `replyAs: "user"` | **以当前授权本人身份**调用 `lark-cli im +messages-reply --as user --reply-in-thread`（正文走 `stdin`）回复话题；需授予 `im:message.send_as_user` 与 `im:message`。缺权限时 fail-closed 记录真实缺失 scope，**绝不偷偷切 Bot 补发**；每段固定带 `[Orca · BotName]` 前缀，不加表情、不发进度卡。 |
| `followUp` | 默认 `owner`：话题建好后你在该话题内直接打字即可续聊，自动忽略其他群成员；设为 `explicit` 则每轮均需显式自 `@`、`@机器人` 或输入私聊前缀。 |

- **防漏与防历史回放**：首次初始化只有成功完成列表读取与启动边界 `seed` 后才会提交游标（失败自动重试，精确时间戳按启动边界过滤）；后续轮询保留 90 秒窗口重叠、断线最多回补 5 分钟，空页只在内存推进扫描位置；最多 2 路并发，优先筛选可轮询的最近 24 小时前 20 个活跃话题（`owner-dm` 与无 `threadId` 会话不挤占名额）。5 分钟内活跃的话题每轮读取，5–60 分钟和更早的话题分别至少间隔 30 秒、120 秒，按各自上次成功读取时间回补。
- **四层防回声与熔断**：发送前登记 `pending` 锁、回执写入持久化 `outbox`、拒绝 `[Orca · ` 前缀消息并中和输出里的 `<at>` / `@all` 标签；60 秒内第 7 次自动续聊触发熔断暂停该话题，显式自 `@` 发送 `/new` 可重置恢复。

---

## 话题隔离与多 Bot 路由

在「访问控制」将群回复模式设为 **`话题回复 (thread)`**，或经个人自 `@` 建聊时，每条新根消息都会创建独立的 Orca 会话。

话题模式下，缺少 `thread_id` 时按 `root_id` 查找绑定；只有 `thread_id` 时可反查原根。未命中绑定时，以 `root_id` 或当前 `message_id`（缺少根时）为回复目标。显式根与话题绑定冲突时拒绝处理，不借用同群最近的话题。Bot 每段均以根消息 ID 加 `reply_in_thread: true` 回复，失败即停止。

首次只收到未知的 `thread_id` 时，会把当前 `message_id` 绑定为根；只要绑定仍在，后续携带不同显式根的消息就会被拒绝，即使群回复模式已切换。`/new` 只重置该话题的 Orca 会话，不会迁移绑定的根消息。

### 内置命令速查

| 命令格式 | 作用范围与效果 |
| :--- | :--- |
| `/<BotName> <需求>` | 将本条消息路由至已勾选白名单中的对应本机 Bot（大小写不敏感精确匹配）；未勾选的名称按普通文本发给主 Bot。话题模式中首条可定 Bot，续聊锁定原 Bot，换 Bot 请新开话题。 |
| `/new` | 重置当前普通会话或当前话题的 Orca 会话映射，下一条消息新建聊天（话题熔断暂停后也可用显式 `/new` 恢复）；若存储删除失败会明确提示而不误报成功。 |
| `/new <BotName> [需求]`<br>`/<BotName> /new [需求]` | 仅重置指定可路由 Bot 的映射，并可选紧跟一段新需求直接开启新对话。 |
| `/status [BotName]` | 以结构化飞书卡片返回当前绑定 Bot、连接/话题身份、会话绑定状态、最近活跃时间、活跃会议数量、群回复模式与可路由 Bot 列表；**绝不输出 App Secret 或白名单 ID**，不消耗 Bot 回合。 |
| `/chats [BotName]` | **仅限 Owner 个人私聊（DM）**：列出当前绑定、会议会话、近期历史与未归属其他受众的本机桌面活跃会话（最多 10 条，fail-closed 绝不暴露其他受众会话）。 |
| `/use [BotName] <序号>` | **仅限 Owner 个人私聊（DM）**：将当前私聊映射切换到 `/chats` 列表中的第 `<序号>` 个会话，并串行锁定会话复用避免并发错配。 |
| `/meet`<br>`/meet [序号] <问题>`<br>`/meet [序号] /<BotName> <任务>`<br>`/meet /new [序号]` | **仅限 Owner 个人私聊（DM）**：零 Token 查当前进行中的飞书会议（多场并行按 1–9 编号选择）；按 `meeting_id` 独立隔离上下文并增量注入实时转写/共享文档问答，或通过 `/meet /<BotName>` 直接 `--chat new` 派活；`/meet /new` 或 `/new /meet` 重置会议会话绑定；命中 `meetingExcludedBots` 的 Bot 会被明确拒绝接触会议上下文。 |

> 所有命令同样先经过完整白名单与提及策略校验，不会绕过访问控制。

### 增强交互能力

- **主标签页宽屏与分组设置面板**：除右侧栏外，通过 `customEditors` + `newFiles` 支持打开 `.feishu-bridge-personal` 文件进入宽屏面板（macOS grouped inset 风格），与侧栏实时双向同步且按字段隔离草稿脏状态（多面板同时编辑不会互相覆盖已关闭的个人配置）。
- **结构化交互卡片与私聊轻提醒**：`/status`、`/chats`、`/use`、`/meet` 及操作提示优先发送飞书结构化交互卡片（所有动态标题/ID 经脱敏与 `lark_md` 转义，不支持卡片的通道自动降级为纯文本）；私聊会话跨日或自第 15 轮起每 5 轮附带一行 `/new` / `/chats` 轻提醒，防止单会话无限滚雪球。
- **处理状态表情 (`OnIt`)**：默认开启，开始处理时添加 `OnIt`（租户不支持时依次回退 `EYES`、`THUMBSUP`），结束后按 `reaction_id` 精确删除；`owner-dm` 与 `user` 本人话题下不加表情。
- **分级进度卡片（默认关闭）**：开启后随回复自适应轮询，并按 1.5 秒节流原地更新卡片（仅在确认本轮 handoff 已进入 transcript 后更新，避免短暂展示上一轮步骤）：
  - **群聊基础卡**：仅显示状态、工具名/状态与耗时，不读本机日志库。
  - **私聊 / 信任发送者细节卡**：仅私聊或 **`open_id` 命中 DM 白名单的信任发送者**（含 `owner-dm` 模式下同样受 `dmAllowlist` 约束）可见思考摘要、工具参数、最新一步输出首行、等待确认与错误文本；数据从本机 Orca SQLite 聊天日志库只读提取，并在渲染前对 `sk-…`、`ghp_…`、`AKIA…`、`Bearer …`、`app_secret=…` 等常见凭据进行 `[已隐藏]` 脱敏兜底。

---

## 安全模型

- **默认拒绝 & 严格群发送者白名单**：DM 必须命中 `dmAllowlist`；群聊必须同时命中 `groupsEnabled` + `groupAllowlist` + `groupSenderAllowlist`（留空 = 无人可驱动）+ 直接 `@机器人`（单独 `@所有人` 拒绝）。缺少 `sender_type`（非 `user`）或 `message_type` 时一律 fail closed。
- **密钥与凭据隔离**：App Secret 仅写入操作系统密钥库（`secrets.protection` 非 `os-keyring` 时拒绝保存、不降级明文），绝不出现在面板、storage、二维码事件或日志中；SDK logger 与插件日志均做结构化脱敏与分泌物擦除。
- **企业内网 TLS 开箱可用**：worker 启动时自动通过 `tls.getCACertificates('system')` 合并系统信任根证书，**永不关闭证书校验**（不设置 `rejectUnauthorized: false`）；若运行环境不支持，可配置 `NODE_EXTRA_CA_CERTS`。
- **回合隐私快照**：每轮开始时锁定当轮配置与 `ReplyTarget`，中途切换群回复模式不会将 `owner-dm` 回合的超时或错误提示泄露回群聊。
- **文本卫生与零遥测**：清洗 C0/C1 控制符、bidi 方向覆盖字符与孤立代理项；不采集、不上报任何遥测；长回复按 4000 字符分段，**绝不**自动调用 `orca artifacts share`；卸载插件自动清理自身 storage 与密钥。

<details>
<summary><strong>展开：已知限制与明确不做的事</strong></summary>

- **仅处理文本与合并转发**：图片、文件、语音、卡片、表情不转发也不下载；引用/合并转发中的非文本条目显示可读占位（如 `[图片]`、`[文件]`）。
- **一轮一条最终回复**：每轮仅转发匹配本轮 handoff 后的最新一条 `assistant` 文本，不流式逐字推送。
- **超时仅停止等待**：回复等待可配 1–60 分钟（默认 2 分钟）；超时后发送提示并继续队列下一条，**不会取消** Orca 内仍在运行的回合。
- **分钟级时间精度边界**：若 `lark-cli` 返回分钟级 `create_time`（无秒），首次启动通过启动窗口 `seed` 去重压制同分钟既有历史消息；精确时间戳则严格按启动边界区分历史与新增。
- **明确不做**：不自动分享外链（`orca artifacts share`）；不在插件沙箱外写自定义配置目录；不引入公网 Webhook 或强依赖 MCP。

</details>

---

## 构建、测试与排错

### 本地开发与验证

```sh
npm ci                 # 安装依赖（仅修改源码/重新打包时需要）
npm run build          # esbuild -> dist/main.mjs + dist/panel.{html,js,css} + dist/LICENSE.preact
npx tsc --noEmit       # TypeScript 类型检查（依赖 .orca/types）
npm run lint           # oxlint 静态检查
npm run test:ci        # 纯 Node 单元测试与集成测试（自动发现 test/*.test.ts）
npm test               # 构建 + orca plugin test .（含 worker 宿主测试）
npm run validate       # orca plugin validate .
npm run check          # orca plugin check .
```

> 打包默认不压缩不混淆，源码随仓库完整交付；在包含 `node_modules` 的目录直接运行 `orca plugin inspect .` 会触发 50 MiB 包体积限制，请在干净提交树上运行或在开发文件夹模式加载。

<details>
<summary><strong>展开：项目目录结构</strong></summary>

| 路径 | 职责 |
| :--- | :--- |
| `orca-plugin.json` | Manifest v2：`trusted-worker`、侧栏面板、宽屏自定义编辑器、状态栏与命令、`secrets:own` + `storage:own` |
| `assets/icon.png` / `cover.webp` / `architecture.svg` | 原创 512×512 应用图标、1600×1000 商店封面与双入口架构矢量图 |
| `src/main.ts` | Worker 入口、连接与身份生命周期、串行配置保存、面板 IPC、状态栏与命令 |
| `src/bridge.ts` / `src/bridge/locks.ts` | 每会话/每话题/每 Bot 互斥队列、策略接入、引用与会议上下文展开、handoff、轮询等待、进度卡、`OnIt` 与回传 |
| `src/commands/` | 独立命令处理器（`chats.ts` 处理 `/chats` 与 `/use`、`status.ts` 处理 `/status`、`types.ts` 定义宿主接口） |
| `src/meeting.ts` / `src/cards.ts` | 飞书进行中会议只读上下文格式化（含边界中和与体积截断）及命令回复结构化飞书卡片构建器 |
| `src/delivery.ts` / `src/message-state.ts` | 三通道严格投递、幂等 UUID、持久化 `inbox`/`outbox`/`pending` 与 WS 待重试队列 |
| `src/incoming.ts` / `src/thread-session.ts` | SDK 批处理安全参数、入站消息标准化、话题绑定存储与冲突校验 |
| `src/lark-cli.ts` / `src/user-poller.ts` | `lark-cli --as user` 封装、白名单增量轮询、首轮安全 seed 与退避调度 |
| `src/policy.ts` / `src/route.ts` / `src/config.ts` | 默认拒绝策略、自 `@` 解析、`/<BotName>` 与 `/new` `/status` 路由、防御性配置归一化 |
| `src/cli.ts` / `src/discovery.ts` / `src/replies.ts` | 本机 `orca` CLI 调用（含 Windows `.cmd` 安全引用）、新会话发现与 transcript 归属 |
| `src/reference.ts` / `src/progress.ts` / `src/journal.ts` | 不可信引用展开、分级脱敏进度卡、Orca 本机 SQLite 日志只读读取 |
| `src/qr.ts` / `src/logger.ts` / `src/system-ca.ts` / `src/chunk.ts` / `src/text.ts` | 扫码一键授权、结构化脱敏日志、系统根证书合并、代码围栏安全分段与控制符净化 |
| `src/panel/` | 自包含 Preact HTML 面板（首次接入 / 四标签设置 / 同源 `BrandMark` / Orca `--orca-*` 主题变量） |
| `test/` | 单元、集成、SDK 管线契约与 Worker 宿主回归测试（`test/fake-orca.mjs`，全程离线无真实网络请求） |
| `build.mjs` / `scripts/test-ci.mjs` | esbuild 确定性打包（带 SDK 裁剪计数校验）与 CI 测试发现脚本 |

</details>

<details>
<summary><strong>展开：完整配置项参考</strong></summary>

| 配置项 | 存储位置与说明 |
| :--- | :--- |
| **App ID / 开放平台** | 明文保存于插件 `storage`；`domain` 支持 `feishu`（默认）或 `lark`。 |
| **App Secret** | 仅存系统密钥库；任何面板事件、配置视图与日志均不含密钥明文。 |
| **Orca Bot & 多 Bot 路由** | 主 Bot 必选；可额外勾选最多 20 个本机 Bot 响应 `/<BotName>`。 |
| **会议隔离名单（`meetingExcludedBots`）** | 禁止接收 `/meet` 飞书会议转写与共享文档的 Bot 名单（如个人创作/隔离型 Bot），不影响其普通 `/<BotName>` 路由。 |
| **DM / 群 / 群发送者白名单** | 每行一个 ID，支持 `#` 注释自动去重；群发送者白名单严格，空名单拒绝全部群成员。 |
| **群回复模式** | `in-place`（群内引用，默认）/ `thread`（严格话题）/ `owner-dm`（仅私聊触发者并附回群链接）。 |
| **个人自 `@` 配置** | 包含总开关、`ownerOpenId`、轮询间隔（5–120 秒）及按 `chat_id` 唯一的会话规则数组。 |
| **`OnIt` 表情 / 进度卡片 / 回复等待** | `OnIt` 默认开；进度卡片默认关；回复等待 1–60 分钟（默认 2 分钟）。 |

</details>

<details>
<summary><strong>展开：CI 与安全扫描门禁</strong></summary>

GitHub Actions 在 `pull_request` 和推送 `main` 时并行执行 6 个固定名称的检查：

| Job | 检查内容 |
| :--- | :--- |
| `ci-build` | `npm ci` → `npm run build` → `git diff --exit-code` 校验提交的 `dist/` 与 `src/` 逐字节一致 |
| `ci-test` | `npm run test:ci` 运行全部离线单测与真实 SDK 管线契约测试 |
| `ci-lint` | `npm run lint`（`oxlint`） |
| `sec-dependency-audit` | `npm audit --omit=dev --audit-level=high` 校验运行时依赖无高危漏洞 |
| `sec-sast` | CodeQL（`javascript-typescript`，忽略 `dist/`） |
| `sec-secret-scan` | gitleaks（校验 SHA256 下载）扫描全量 git 历史，零历史例外指纹 |

本地专属门禁（GitHub 托管 runner 无 Orca 宿主）：`npx tsc --noEmit`、`npm test`（`orca plugin test .`）、`npm run validate`、`npm run check`。

</details>

<details>
<summary><strong>展开：常见排错与端到端验收清单</strong></summary>

### 常见问题排查

- **「找不到 orca 命令行」**：将 `orca`（Linux 为 `orca-ide`）加入 `PATH`，或设置环境变量 `ORCA_CLI_COMMAND`。
- **`no_active_sender_terminal`**：插件发送必须保留 `--from plugin:feishu-bridge-personal` 身份标记。
- **提示「Bot 客户端未配置」**：确认顶部状态卡已点 **连接** 且变为 **Feishu 已连接**；仅用 `user` 本人话题可不连 Bot，但 `bot` 和 `owner-dm` 依赖已连接的 Bot 客户端。
- **收不到群消息**：依次检查「允许群聊」开关、群 `chat_id` 白名单、**群内发送者 `open_id` 白名单**（留空不放行）、机器人是否已入群且消息直接 `@机器人`。
- **个人自 `@` 提示 `missing_scope`**：核对本机 `lark-cli auth status --json` 权限；使用本人话题回复需授权 `im:message.send_as_user` 和 `im:message`。
- **消息重复或随机丢失**：排查是否同时启用了原版 `williamscohen.feishu-bridge` 或其他 Bot 客户端共用同一个 App ID（如远程 `botmux` 的代答模式）。
- **查看实时日志**：执行 `orca plugin logs local.feishu-bridge-personal`（或已安装 ID `suqihui1102-a11x.feishu-bridge-personal`）。

### 手动端到端验收要点

1. `orca plugin validate .` / `check .` 通过，开发文件夹加载并批准。
2. 扫码或手动保存凭据、选定主 Bot 并点 **连接** → 状态栏显示「Feishu 已连接」。
3. 白名单 DM 发送 `你好` → 收到回复；非白名单账号发消息 → 拒绝并在「最近被拒绝的来源」出现可一键加入的 `open_id`。
4. 群聊开启 `thread` 模式，同时在两个不同消息下 `@机器人` → 分别建独立话题与独立 Orca 会话，互不合并串台。
5. 个人白名单群内发送 `@你自己 /status` 与 `@你自己 <需求>` → 按所配 `bot` / `owner-dm` / `user` 通道回传，且话题内直接发后续消息可自动续聊。
6. 验证 `/<BotName>` 多 Bot 路由、`/new` 重置、引用回复匿名展开、超 4000 字 `(1/2)` 分段、断开/重连及卸载清理。
7. 私聊验证 `/chats`、`/use <序号>`、`/meet` 活跃会议列表与增量问答、`/meet /<BotName>` 派活及 `meetingExcludedBots` 隔离阻断。

</details>

---

## 卸载与开源许可

- **卸载**：在 Orca 中卸载插件会自动删除本插件的 `storage` 与系统密钥库条目，不影响飞书应用与 Orca Bot 本身。
- **许可**：基于 [MIT License](LICENSE) 开源；保留上游 `williamscohen/orca-feishu-plugin` 版权声明，面板内联的 Preact 许可见 [dist/LICENSE.preact](dist/LICENSE.preact)。
