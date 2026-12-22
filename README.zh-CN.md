<div align="center">

<img src="docs/assets/banner.jpg" alt="Infinito banner" width="100%">

# Infinito ∞ 无限流

**永不拉取的信息流——每一条，都是刚刚诞生的。**

一个开放协议（`infinito/0.1`）+ 一个本地优先、零依赖的引擎，用来生成**无限、AI 实时生成、只属于你**的信息流。

[![license](https://img.shields.io/badge/license-MIT-brightgreen)](LICENSE)
[![node](https://img.shields.io/badge/node-%E2%89%A518.17-339933?logo=node.js&logoColor=white)](package.json)
[![dependencies](https://img.shields.io/badge/dependencies-0-blue)](package.json)
[![spec](https://img.shields.io/badge/spec-infinito%2F0.1-8b7bff)](docs/PROTOCOL.md)

[**▶ 打开单文件演示**](docs/demo.html) · [协议规范](docs/PROTOCOL.md) · [架构](docs/ARCHITECTURE.md) · [挑战榜](ROADMAP.md) · [English README](README.md)

<img src="docs/assets/screenshot-desktop.jpg" alt="Infinito 信息流" width="100%">

</div>

---

## 这是什么

你刷过的每一条信息流都是**有限的**：它从"已经存在的内容库"里被拉取出来。

Infinito 把它倒过来。一个 **频道（Channel）** 是一段生成程序——人设 + 素材池 + 约束；一条 **碎片（Shard）** 是信息流里的一项内容：**在你滑到它的那一秒才诞生**，逐字流式吐出，从未被"拉取"，因为一秒前它还不存在。

- 🌀 **没有尽头**：没有会被刷完的数据库，`seq` 可以走到无穷。
- 🧬 **变异（Mutate）**：不只是往下滑——把某个念头"叉出去"。变异是父碎片的子节点，会与另一个素材杂交；血缘写进协议里。
- ✦ **为什么推给你**：每条碎片都带一句人话解释它的推送理由，没有黑箱算法。
- 🛡️ **口味只属于你**：兴趣向量存在本机，永不上传。
- 🔑 **零配置、零依赖**：`node bin/infinito.mjs` 离线就能跑；想接大模型，任何 OpenAI 兼容端点都行。

> **为什么是现在？** 生成模型已经便宜到可以"按次生成"；Agent 开始拥有品味；开放协议（RSS、ActivityPub、MCP）一再证明"谁都能托管"才活得久。"生成式信息流"缺的是一份协议——这里先写一版。

## 30 秒上手

```bash
git clone https://github.com/xpzxjr/infinito.git && cd infinito
node bin/infinito.mjs            # → http://localhost:8787
```

Node ≥ 18.17，**零依赖、无需构建、无需 API Key**。内置的"程序化缪斯"（Muse）可以离线写完每一条。

| 按键 | 作用 |
| --- | --- |
| `↑` `↓` / `J` `K` / 滚动 | 切换碎片 |
| `L` | 喜欢 → 调整兴趣向量并切到下一条 |
| `S` | 跳过 → 告诉引擎你不想要什么 |
| `M` | 🧬 把当前碎片变异成子节点 |
| `A` | 开关自动播放 |

**不想开终端？** 打开 [`docs/demo.html`](docs/demo.html)——一个自包含单文件，把整个引擎（muse + engine + 界面 + 频道）放进浏览器里跑。开启 GitHub Pages 后，它就是你的在线试玩页（Settings → Pages → Source: **GitHub Actions**，`.github/workflows/pages.yml` 已备好）。

### 装成 App（PWA）——不用上架应用商店

这个页面本身就是完整 PWA，线上地址：**https://xpzxjr.github.io/infinito/**

- **iPhone / iPad（Safari）** → 分享 ⤴ → **添加到主屏幕**
- **安卓（Chrome）** → ⋮ → **安装应用**（或直接点页面右上角的「安装 App」）
- **桌面（Chrome / Edge）** → 地址栏右侧的安装图标

装好之后是全屏启动、有自己的图标、没有地址栏；Service Worker 会缓存应用外壳，**断网也能刷**——频道缓存在本机，`/api` 连不上时自动切回内置的 Muse 生成器。相关文件：`public/manifest.webmanifest`、`public/sw.js`、`public/icons/*`（`scripts/build-demo.mjs` 会一并复制到 `docs/`）。

### 自带埋点（本地优先，默认不出设备）

`public/analytics.mjs` 只记录改进信息流真正需要的少数事件——`shard_view`、`shard_ready`（首字延迟）、`dwell`、`like`、`skip`、`mutate`、`poll_vote`、`install`、`app_open`、`session_end`——存在 `localStorage`，并在兴趣面板里显示「今日」「连续天」。**不配置 endpoint 就什么都不会发出去**（`<meta name="infinito-analytics" content="…">` 或 `window.INFINITO_ANALYTICS_ENDPOINT` 开启上报）。事件表、派生指标和一个 20 行的收集器示例见 [`docs/ANALYTICS.md`](docs/ANALYTICS.md)。

### 接入你自己的大模型（可选）

任何 OpenAI 兼容的 `/chat/completions` 端点都行——OpenAI、DeepSeek、OpenRouter、本地 Ollama、vLLM……

```bash
export INFINITO_PROVIDER=openai-compatible
export OPENAI_BASE_URL=https://api.deepseek.com/v1     # 默认 https://api.openai.com/v1
export OPENAI_API_KEY=sk-...
export INFINITO_MODEL=deepseek-chat                    # 默认 gpt-4o-mini
node bin/infinito.mjs
```

模型只负责写"草稿"，引擎用同一套 `infinito/0.1` 信封把它包起来；模型出错或超时会静默回退到程序化缪斯——信息流永远不会断。完整说明见 [README.md](README.md)。

## 里面有什么

| | |
| --- | --- |
| 🌀 **流式，而非加载** | SSE：`meta` → `delta`… → `ready`，文字生成到哪就打到哪 |
| 🧬 **变异树** | 每条碎片可带 `parent`；点击变异会丢弃已预取的未来并插入子节点 |
| ✦ **透明的推送** | `why` 用一句话解释推荐原因（如"你最近对「evolution」停留更久"） |
| 📊 **本机兴趣向量** | `like` / `skip` / `dwell` 更新带衰减的标签权重，最多保留 8 个 |
| 🎨 **生成式视觉** | 5 种 Canvas 图案（`orbit` `nebula` `rain` `signal` `constellation`），由种子 + 4 色调色板绘制，零图片素材 |
| 📚 **内置 4 个频道** | 宇宙重播 · Founder's Almanac 2027 · 凌晨三点电台 · Curiosity Wire（46 个手写素材单元） |
| 🧩 **频道即数据** | 一个频道就是一个 JSON 文件，放在 `channels/`——最适合第一个 PR |
| 📲 **可安装 PWA** | `manifest` + Service Worker：添加到主屏幕、全屏启动、断网可用（自动切本地引擎） |
| 📈 **本机埋点** | 事件队列 + 今日/连续天统计；默认不出设备，配一个 endpoint 即可上报 |
| 🧪 **30 个测试** | 只用 `node --test`，没有测试框架依赖 |
| 📦 **单文件演示** | `npm run demo` 把整个应用打进 `docs/index.html` + `docs/demo.html`（约 91 KB，可离线） |

## 它是怎么跑的

```mermaid
flowchart LR
    A["channels/*.json<br/>Channel = 人设 + 素材 + 约束"] --> B
    I["兴趣向量<br/>（在你设备上）"] --> B
    subgraph ENGINE["engine.mjs — 同构状态机"]
      B["stream({channel, mutate?, exclude?})"] --> C["选素材<br/>按兴趣加权 + 随机探索"]
      C --> D["Muse 作曲 → 草稿<br/>或 LLM Provider → 草稿"]
      D --> E["finalizeShard()<br/>信封 + 视觉 + why + id"]
      E --> F["meta → delta* → ready"]
    end
    F --> G["SSE /api/shard"] --> H["浏览器信息流<br/>Canvas 画面 + 流式文字"]
    H -- "like / skip / dwell / mutate" --> I
    H -- "POST /api/feedback" --> I
```

核心只有两个文件：`public/muse.mjs`（PRNG、作曲器、兴趣向量、信封）与 `public/engine.mjs`（`stream()` / `feedback()` / 血缘）。它们不 import 任何东西，Node 服务端和浏览器演示**运行的是同一份代码**。详见 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) 与 [docs/PROTOCOL.md](docs/PROTOCOL.md)。

## 协议 60 秒版 — `infinito/0.1`

三个对象、四个路由，JSON over HTTP，流式走 Server-Sent Events。

| 路由 | 返回 |
| --- | --- |
| `GET /api/channels` | `{ spec, provider, channels: Channel[] }` |
| `GET /api/shard?channel=&mutate=&exclude=` | `text/event-stream`：`meta` → `delta`* → `ready` |
| `POST /api/feedback` `{ shardId, signal: "like"\|"skip"\|"dwell", dwellMs }` | 更新后的兴趣快照 |
| `GET /api/interest` | `{ count, tags: [{ tag, weight }] }` |

```json
// 一条 Shard
{
  "spec": "infinito/0.1", "id": "sh_1a2b3c4", "channel": "cosmos-rewind-zh", "seq": 12,
  "kicker": "岔路 #012 · 5.4 亿年前",
  "headline": "如果寒武纪没有长出第一只眼睛",
  "body": "光不再值得被追逐。…",
  "tags": ["evolution", "biology", "senses"],
  "visual": { "motif": "nebula", "palette": ["#05071a", "#1b1a52", "#7c5cff", "#ffb86b"], "seed": 153504168 },
  "hook": { "type": "poll", "question": "你敢搬进这条时间线吗？", "options": ["敢", "不敢"] },
  "why": "你最近对「evolution」停留更久，所以推给你。",
  "parent": null, "material": "cosmos-rewind-zh#02",
  "generator": { "provider": "procedural", "model": "infinito-muse-0.1" }
}
```

字段语义、设计规则与一致性清单见 [docs/PROTOCOL.md](docs/PROTOCOL.md)。

## 挑战榜——来一起改变"信息流"

Infinito 是一份协议提案，不是成品。以下是公认"难而值得"的问题，**全部尚未认领**——开一个标题为 `challenge: <名字>` 的 issue 即可拿下。

| # | 挑战 | 规模 | 方向 |
| --- | --- | --- | --- |
| 1 | **视频碎片**：把 `visual` 变成真正的 9:16 短视频（先出海报流式上文字，再无缝替换成片），接入任意文生视频 API | L | 生成 |
| 2 | **连续流**：`GET /api/stream` 长连接 SSE，带背压、预取与客户端确认 | M | 协议 |
| 3 | **向量化兴趣**：用小型 embedding（WebGPU MiniLM）替换按标签计数，并给出"是否更懂你"的评测 | M | 个性化 |
| 4 | **更多 Provider**：Anthropic、Gemini、Ollama、llama.cpp，以及 LLM 的逐 token 流式输出 | S–M | 模型接入 |
| 5 | **整条流在端侧跑**：WebGPU / MLC，模型 + 引擎都在标签页里，零网络、零服务端 | XL | 端侧 |
| 6 | **溯源与安全**：签名碎片、本地审核钩子、"这是谁生成的"可验证印章 | M | 信任 |
| 7 | **去平台的频道发现**：把频道做成 feed，用 libp2p 或 RSS/Atom 桥发布与订阅 | XL | 网络 |
| 8 | **PWA 离线流**：可安装、预取后 3 条碎片、断网续刷 | M | 客户端 |
| 9 | **频道工作室**：在浏览器里创作/派生频道，prompt-as-code，导出 JSON，即时预览 | M | 工具 |
| 10 | **音频碎片**：每条碎片配 TTS 旁白或音乐，做一个熄屏也能听的电台频道 | L | 多模态 |
| 11 | **变异树浏览器**：把一次刷流的血缘可视化，一条分支可以生成分享链接 | M | 客户端 |
| 12 | **一个动真格的评测基准**：生成式信息流怎么衡量——惊喜度、连贯性、不重复、"你会不会继续滑"？定义它、实现它、让它可被证伪 | M–L | 研究 |

同样欢迎：**新频道**（一个 JSON + 10–12 条素材）、**协议文档翻译**、**无障碍审计**。

## 参与方式

读 [`CONTRIBUTING.md`](CONTRIBUTING.md)。一句话版：

- `node --test` 必须全绿；核心（`public/muse.mjs`、`public/engine.mjs`、`src/server.mjs`）**保持零依赖**。
- `good first issue` 标签：加频道、加 Provider、翻译文档、修界面小毛病。
- 协议变更走带 `spec` 标签的 issue；`infinito/0.1` 刻意保持很小，并向后可读。

**不写代码也能帮忙**：自己跑一周，说说哪里让你意外；设计一个频道；把协议玩坏然后告诉我们哪里疼；或者把 Demo 分享出去。

## 设计原则

1. **生而新鲜，而非被拉取**：如果一条碎片可以被缓存，它就该换一种方式生成。
2. **亮出理由**：每一次推送都有一句人话解释。
3. **口味归你**：没有账号、没有埋点、没有服务端画像。
4. **核心是规范，不是一家公司**：`muse` + `engine` 之外的一切都是可替换的适配器。
5. **零依赖**：一次 `git clone`、一个 `node`、一个要先读的文件。

## 许可证

[MIT](LICENSE) © 2026 Gary (xpzxjr) and Infinito contributors

<div align="center">
<sub>Fork 它，托管一个频道，把规范玩坏——这才是重点。</sub>
</div>