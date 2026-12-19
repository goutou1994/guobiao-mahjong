# 中国国标麻将（WebGL 3D 多人联机版）

基于 **TypeScript + Three.js (WebGL) + React + Socket.IO** 开发的中国国标麻将（MCR）3D 多人联机网页游戏，专为局域网好友联机与国标新手入门打造。

## 核心特性

- **完整国标 81 番规则**：
  - 完整实现 81 个标准番种及特殊和牌（七对、十三幺、全不靠、七星不靠、组合龙等）与五大计番原则（不重复、不拆移、不得相同、就高不就低、套算一次）。
  - **8 番起和（花牌不计入起和）**：支持开关 8 张花牌（144/136 张），牌型基础番达到 8 番起和后，每张花牌额外计 1 番。
  - **双计分模式**：大厅可自由切换 **国标标准计分**（底分 8）与 **普通包铳模式**（点炮放铳者全付，自摸三家付）。
- **局域网多人联机与 AI 补位**：
  - 本地一键开服，启动后自动输出本机及局域网地址，同 Wi-Fi 好友打开浏览器即可加入。
  - 人数不足 4 人时房主可一键添加/移除具备 8 番意识的本地 AI 机器人。
  - 支持开服参数与房主大厅配置**出牌/响应倒计时**（含不限时）、`localStorage` 无缝断线重连与一键托管。
- **四大新手辅助神器**：
  1. **内置 81 番图鉴**：支持番名/拼音/番数检索、图文牌例、不计提示与“当前手牌相关”一键过滤。
  2. **实时番数与听牌分析**：实时提示当前确认番数及距离 8 番还差几番；轮到出牌若可听牌，会在 3D 手牌上方显示“听 / 不足 8 番”角标并列出每张听牌的完整番种明细与剩余可见张数。
  3. **一键本地牌型推荐**：严格公平（仅使用己方手牌与场上已公开明牌），输出 Top 3~5 条可执行路线（最快听牌 / 稳达 8 番 / 高番路线）。
  4. **一键复制 AI 军师提示词**：一键复制无歧义中文牌面与完整牌局上下文，直接粘贴给 ChatGPT / Claude / Gemini / DeepSeek 获取专业指导。
- **3D WebGL 牌桌与人性化交互**：
  - Three.js 实时渲染 3D 牌桌、动态牌山、骰子、牌河、副露、补花与抛物线出牌动画。
  - 支持悬停/选中**同牌高亮**（自动标出场面已现张数）、3 档视角切换、3 套牌桌主题色与 Web Audio 清脆麻将音效。

---

## 快速开始

### 1. 安装依赖

```bash
npm install
```

### 2. 开发模式启动（热重载）

```bash
npm run dev
```

- 前端开发地址：`http://localhost:5173`
- 后端服务地址：`http://localhost:3000`

### 3. 生产构建与单端口局域网开服（推荐联机使用）

```bash
npm run build
npm start
```

启动后控制台会自动输出本机与局域网 IP 访问地址（例如 `http://192.168.x.x:3000`），局域网内好友直接打开同一地址即可联机！

### 开服命令行 / 环境变量配置

```bash
# 自定义端口、出牌倒计时(秒, 0为不限时)、响应倒计时、默认计分模式(mcr/simple)
npm start -- --port 3000 --turn-timeout 30 --claim-timeout 15 --scoring mcr

# 开启 GM 调试模式（在大厅与局内顶栏显示「GM 调试」按钮，可一键预览大牌动画与结算界面）
npm run start:gm
# 或开发热重载 GM 模式
npm run dev:gm
```

或使用环境变量：`PORT`、`TURN_TIMEOUT`、`CLAIM_TIMEOUT`、`SCORING_MODE`、`ENABLE_FLOWERS=false`。

### 4. 公网服务器部署（推荐：后台一键开服 + 自动拉起守护进程）

内置了跨平台后台守护脚本（`scripts/server.sh` / `scripts/server-daemon.mjs`），开箱即用：
- **后台常驻 + 自动拉起**：脱离终端在后台运行（忽略 `SIGHUP`，断开 SSH 不会退出），若游戏服务异常崩溃会自动退避重启。
- **异常重启 / 频繁更新不换密钥、不踢老好友**：
  - 自动将邀请密钥与会话签名密钥持久化到 `.mahjong-server/invite-state.json`（`0600` 权限，已加入 `.gitignore`）。
  - 好友**只需点击一次邀请链接**，浏览器就会获得**永久通行证**（服务端永不过期 + 浏览器 400 天 `HttpOnly` Cookie 并在每次打开页面时自动续期）。
  - 以后你一天拉代码更新、重启服务器 5 次，或者服务崩溃自动拉起，**都不需要重发邀请链接，老好友刷新页面就能继续玩**。
- **一键更新上线**：服务器无需手动停服或敲多条命令，直接执行 `./scripts/server.sh update` 即可自动 `git pull` → 按需 `npm install` → 后台构建 → 保留密钥无缝重启。
- **启动自动打印完整邀请链接**：首次未构建时会自动执行 `npm run build`，待端口监听就绪后直接输出邀请密钥、完整链接、PID 与日志路径。

```bash
# 首次拉取代码后安装依赖并后台启动（示例：监听 18888 端口，最多允许 6 台设备激活）
npm install
chmod +x scripts/server.sh
./scripts/server.sh start --port 18888 --public-url http://<你的服务器公网IP>:18888 --max-invites 6

# 日常更新项目：一键拉取最新提交、重新构建并无缝重启（保留原邀请链接与所有老好友永久通行证）
./scripts/server.sh update

# 随时重新查看运行状态、重启次数与当前最新邀请链接
./scripts/server.sh info

# 查看日志（-f 实时跟踪）
./scripts/server.sh logs -f

# 手动重启（默认沿用上次参数、原邀请链接与老好友凭证）
./scripts/server.sh restart

# 仅更换新的邀请链接（旧链接失效，但已点过旧链接的老好友继续永久通行）
./scripts/server.sh restart --new-secret

# 紧急重置：更换链接并注销全部已激活设备（所有人都需要重新点击新邀请链接）
./scripts/server.sh restart --revoke-all

# 停止守护进程与游戏服务（保留持久化密钥）
./scripts/server.sh stop
```

> Windows 或任意平台也可用 npm 命令操作：`npm run daemon:start -- --port 18888`、`npm run daemon:update`、`npm run daemon:info`、`npm run daemon:logs`、`npm run daemon:restart`、`npm run daemon:stop`。

#### 私密邀请门禁说明（默认由守护脚本自动开启）

如果要在云服务器公网联机，强烈建议开启内置的 **邀请链接门禁模式（`--invite`）**：
- 直接访问服务器端口、首页、静态资源、API 或 WebSocket 时，未携带有效通行证的请求一律返回静默空 `404`（不暴露任何 HTML / 麻将指纹）。
- 只有通过房主分享的 `/join/<随机密钥>` 邀请链接进入的好友，才会由服务端签发 `HttpOnly` 通行证 Cookie 并自动跳转到干净的 `/` 大厅（地址栏不残留密钥）。
- 支持**链接有效期**、**最大激活设备数限制**、**暴力猜解限流**，且房主可在大厅一键**复制邀请链接**或**更换新链接**（更换后旧链接对新访客立即失效，已入座好友不受影响）。

#### 方案 A：Cloudflare Quick Tunnel（强烈推荐，免域名、免账号、零开放公网端口、自带 HTTPS）

服务器防火墙可以**不开放任何入站端口**，游戏只监听本机回环地址 `127.0.0.1`：

```bash
# 1. 构建并仅监听本机 127.0.0.1 + 开启邀请门禁（最多允许 6 台设备激活）
npm run build
npm start -- --host 127.0.0.1 --port 3000 --invite --max-invites 6

# 2. 在另一个终端（或 tmux/screen）启动 Cloudflare 临时隧道（需安装 cloudflared，无需登录账号）
cloudflared tunnel --url http://127.0.0.1:3000
```

操作步骤：
1. 从 `cloudflared` 输出中获取临时 HTTPS 域名（如 `https://xxx-yyy.trycloudflare.com`）；
2. 从游戏服务端控制台获取邀请路径（如 `/join/AbCdEf...`），拼接为 `https://xxx-yyy.trycloudflare.com/join/AbCdEf...`；
3. 房主先用浏览器打开该链接入座后，即可在游戏大厅直接点击 **「复制邀请链接」** 发给好友（也可以随时点击 **「更换链接」**）。

#### 方案 B：直接公网 IP + 非标准端口 + 邀请门禁

如果不方便使用隧道，也可直接在服务器防火墙仅放行一个非标准端口（如 `18888`），并开启门禁与激活上限：

```bash
npm run build
npm start -- --port 18888 --invite --max-invites 6 --invite-ttl 720
```

然后把 `http://<你的服务器公网IP>:18888/join/<控制台输出的密钥>` 发给好友即可（系统会自动检测 HTTP/HTTPS 协议以兼容无域名直连）。

#### 邀请门禁全部参数 / 环境变量

| 命令行参数 | 环境变量 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `--invite` | `INVITE_MODE=true` | 关闭 | 开启邀请链接门禁（局域网默认关闭） |
| `--host` | `HOST` | `0.0.0.0` | 监听地址（配合隧道/反代时设为 `127.0.0.1`） |
| `--invite-secret` | `INVITE_SECRET` | 启动随机生成 | 指定固定邀请密钥（设置后自动开启门禁） |
| `--invite-ttl` | `INVITE_TTL_MINUTES` | `720`（守护脚本默认 `0`） | 邀请链接有效期（分钟，`0` 表示永不过期） |
| `--session-hours` | `INVITE_SESSION_HOURS` | `0`（永久通行） | 已激活设备通行证有效期（小时，`0` = 永久有效 + 每次访问自动续期） |
| `--max-invites` | `MAX_INVITES` | `0`（不限） | 当前邀请链接最多可激活的新设备数（推荐设为 `6`） |
| `--public-url` | `PUBLIC_URL` | 无 | 可选公网前缀（用于启动日志直接拼出完整链接） |

### 5. 运行自动化单元测试

```bash
npm test
```
