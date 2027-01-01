<p align="center"><img src="blade/logo.png" alt="BLADE CIRCUIT · 像素格斗" width="320"></p>

# BLADE CIRCUIT · 像素格斗 (TapeTape Service Account + DeWEB Game)

面向 **TapeTape**（TapeOut 广场）打造的社交像素格斗服务号与单文件 60FPS 像素格斗游戏，收录 **27 位 TapeOut 社区 Q 版像素角色**。

A social pixel fighting **TapeTape Service Account** + standalone 60FPS 2D fighting game featuring **27 TapeOut community chibi fighters**.

- **Live Game / 在线试玩**: `https://0xweb3ti.github.io/blade-circuit/blade/`
- **Service Account Spec / 平台规范**: `https://service.tapetape.org/docs` (runtime 1, `push: true`, zero `net`, zero `secrets`)

---

## ✨ v2 新特性 / What's New in v2

### 📱 手机端优先体验 / Mobile-First In-App Browser
- **横竖屏自适应布局 / Responsive Portrait & Landscape**: 竖屏大图 + 舒适拇指按键；横屏自动进入全屏街机模式，半透明悬浮虚拟手柄贴合安全区（`safe-area-inset`）。
- **真多点触控与震动反馈 / True Multi-Touch & Haptics**: 独立 Pointer ID 追踪，支持左手滑步移动 + 右手同时出招；支持震动反馈（`navigator.vibrate`）与首次点击自动解锁音效。
- **零滚动防误触 / Zero Scroll & Zoom Lock**: 禁用页面滚动、双击缩放与长按选中。

### 💥 打击感升级 / Game Feel Polish
- **K.O. 慢动作与定格闪光 / KO Slow-Mo & Impact Flash**
- **连击计数器 HUD / Arcade Combo Counter**: 实时显示连击数与累计伤害
- **命中冲击波与屏幕震动 / Impact Rings & Screen Shake**
- **完美击倒 / PERFECT! 播报与 60 秒 Boss Raid 专属提示**

### 🚀 病毒式分享闭环 / Viral Share Loop
- **战绩卡片生成 / Canvas Share Card**: 每局结束自动在 Canvas 生成 900×520 赛博像素战绩图（角色头像、段位等级、比分/Boss伤害、最高连击、结果码与游戏链接）。
- **一键分享 / Web Share + Fallback**: 支持手机系统原生分享图片（Web Share API），不支持时自动降级为下载 PNG + 复制炫耀文案。
- **「挑战我的分数」链接 / "Beat My Score" Links**: 局内一键生成同对手、同随机种子的挑战链接，好友点开即显示你的目标分数并尝试破纪录！

### 🏅 离线成长系统 / Offline Progression
- **经验与等级称号 / XP, Level & Titles**（localStorage 不可用时自动内存降级，零网络请求）
- **27 位角色全部免费畅玩 + 精通星级徽章（★ / ★★ / ★★★） / All 27 Playable + Mastery Stars**
- **每日 3 项任务、每日连登与 8 项成就徽章 / Daily Missions, Daily Streak & 8 Achievements**

### 🐉 服务号全新社交玩法 / Bot Social Upgrades (`bot.js`)
- **每周全服世界 Boss（Boss Raid）**: 全服玩家共同攻打共享 5,000 HP 血条，提交游戏生成的团本伤害码 `BC-R<周>-D<伤害>-<角色>-<校验>` 累计输出，显示 Top 贡献榜，击杀 Boss 时触发全服庆贺与「🐉 屠龙勇者」徽章！
- **每周赛季排行榜 & 赛季霸主**: 好友对战、每日挑战、世界 Boss 与每日任务均累计每周赛季积分，每周一 00:00（UTC+8）自动结算上周冠军并颁发「👑 赛季霸主」称号。
- **每日活跃连击与 3 项任务**: 在「📊 战绩与任务」查看进度，当日完成全部 3 项额外奖励 +25 赛季积分。
- **v1 数据无缝兼容 / Seamless v1 Data Migration**: 保留所有老玩家的 ELO、胜负记录与宿敌数据。

---

## 🛡 v2.2 战队 / Clans (v2.2)

- **创建 / 加入**：大厅点 **🛡 战队** → ➕ 创建战队（名称 2～12 字，标签 2～5 位字母或数字，显示为 [TAPE]），或 🔑 用战队码加入。队长可点 📨 邀请好友 生成可转发的邀请文字和「✅ 接受战队邀请」按钮。每人只能加入一个战队，每队最多 30 人。
- **管理**：队长可任命/取消副队长（最多 2 名）、移出成员、转让队长；副队长可移出普通队员；成员可退出。队长退出时自动交给副队长或最早加入的成员，最后一人退出则解散。
- **战队页**：成员与本周贡献、战队等级/XP、本周积分与排名、总奖杯（成员 ELO 之和）、身份与战队码。
- **战队积分**：成员获得的赛季积分（好友挑战、每日挑战、世界Boss、任务奖励）同步计入战队；不同战队成员之间的好友挑战，获胜方战队额外 +15，平局各 +5。
- **每周战队榜**：每周一 00:00（北京时间）结算，第 1 名战队获得 👑，全员获得「🛡战队冠军」称号；旧榜归档并定期清理。
- **世界Boss**：Boss 页面显示「🛡 战队贡献榜」；战队首次进入前三、或 Boss 被击杀时，向战队成员发送一次温和提醒（有数量上限，不重复打扰）。
- **游戏内**：机器人发出的游戏链接带上 `&cl=标签`，胜利结算画面和分享卡片会显示 [标签]。
- 名称和标签会过滤不雅词和冒充官方/管理员的名称；老玩家数据自动兼容。

- **Create / join**: tap **🛡 Clan** in the lobby → ➕ Create clan (name 2-12 chars, tag 2-5 letters/digits shown as [TAPE]) or 🔑 Join with a clan code. Leaders can tap 📨 Invite to get shareable invite text plus an accept button. One clan per player, max 30 members.
- **Manage**: the leader can promote/demote deputies (max 2), kick, and transfer leadership; deputies can remove regular members; anyone can leave. If the leader leaves, leadership passes to a deputy or the earliest member; the clan disbands when the last member leaves.
- **Clan page**: members with weekly contribution, clan level/XP, weekly points and rank, total trophies (sum of members' ELO), role and clan code.
- **Clan points**: members' season points (friend challenges, daily fights, Boss Raid, mission bonus) also count for the clan; friend challenges between members of different clans give the winner's clan +15, or +5 each on a draw.
- **Weekly clan leaderboard**: settles Monday 00:00 (UTC+8); the #1 clan gets a 👑 and all its members get the 🛡 Clan Champion title; old boards are archived and pruned.
- **Boss Raid**: the raid page lists 🛡 clan contributors; clan members get one gentle push when their clan first enters the top 3 or when the boss falls (capped, no duplicates).
- **In game**: bot game links carry `&cl=TAG`, and the victory screen and share card show [TAG].
- Names/tags are filtered for profanity and impersonation; existing player data is migrated automatically.

## 📱 v2.3 手机横屏与操作 / Mobile landscape & controls (v2.3)

- **手机横屏**：手机上竞技场背景铺满整个屏幕，超级必杀能量条移到顶部 HUD；手机竖持时整个游戏自动旋转 90° 铺满屏幕（横屏显示），触摸坐标同步换算；手机真正横过来时无缝切换为原生横屏。首次点按会尝试锁定横屏/全屏，失败也不影响（多数应用内浏览器会禁止）。
- **标准触屏操作**：左侧任意位置按下出现浮动摇杆（左右移动、上推跳跃、下拉防御、快速横滑冲刺）；右侧菱形四键：左 轻击、右 重击、上 特技、下 超必杀（满能量发光）。支持多点触控、可选震动、半透明不遮挡角色。
- **简单模式**：触屏默认开启，连续点按轻击自动连招，特技/超必杀单点即可使出；可切换「专业」手动模式。键盘默认专业模式。
- **⚙ 操作设置**：按键大小、透明度、左手模式、震动、简单/专业、键盘改键（保存到本机，可恢复默认）和操作指南。
- **手柄**：支持标准手柄（左摇杆/十字键移动，A/X 轻击、B 重击、Y 特技、RB/RT 超必杀），连接时提示。
- 电脑版界面与默认键位保持不变。

- **Phones play in landscape**: the arena background fills the entire phone screen, and the super meters are in the top HUD. holding the phone upright rotates the whole game 90° to fill the screen, with touch coordinates mapped through the rotation; turning the phone sideways switches seamlessly to native landscape. The first tap tries orientation lock / fullscreen; if the in-app browser blocks it, nothing breaks.
- **Standard touch controls**: a floating joystick appears wherever the left thumb lands (left/right move, up jump, down block, quick horizontal flick dash); four diamond buttons on the right: left Light, right Heavy, top Special, bottom Super (glows when ready). Multi-touch, optional haptics, semi-transparent.
- **Easy mode**: on by default for touch; repeated Light taps chain combos and Special/Super come out with one tap. A Pro toggle restores manual play. Keyboard defaults to Pro.
- **⚙ Controls settings**: button size, opacity, left-handed mode, haptics, Easy/Pro, keyboard remapping (saved on the device, reset to defaults) and a controls guide.
- **Gamepad**: standard mapping (left stick/D-pad move, A/X Light, B Heavy, Y Special, RB/RT Super) with a connected toast.
- Desktop layout and default key bindings are unchanged.

## ⚔ v2.4 军械库与 BEM / Armory & BEM (v2.4)

- **BEM 游戏积分 / In-game BEM points**：通过对战获得，仅限游戏内使用，非链上代币。Earned by playing, stored on the device with your progress (with the in-memory fallback), never purchasable.
  - 胜利 +24 · 完成对局 +8 · 连击每多 1 击 +2（最多 +12）· 完胜 +8 · Boss 伤害每 15 点 +1（最多 +30）
  - 每完成一项每日任务 +10 · 每日连登 +4 × 天数（最多 5 天）· 新成就每个 +15 · 升级 +25 · 每个角色首次获胜 +12
  - 老存档首次升级时按以往战绩获得最多 150 BEM 欢迎奖励。
- **⚔ 军械库 / Armory**：顶栏按钮打开商店与背包。14 件像素武器，分普通 / 稀有 / 史诗 / 传说，部分需要等级或角色熟练度解锁。购买需二次确认，新武器带 NEW 标记。
- **装备 / Equip**：装备对所有角色生效，可随时卸下。战斗中武器会出现在角色手中，并带有武器颜色的挥砍轨迹与命中火花。
- **平衡 / Balance**：武器效果是互换取舍（例如攻击距离 +22% 但移速 -10%），只在闯关、单人对战和双人同屏生效。好友挑战 (?c)、每日挑战 (?d)、世界Boss (?r) 和挑战分数链接 (?bs) 中为**公平模式 · 武器仅外观**，结果码格式不变。
- **分享卡片 / Share card**：显示已装备的武器和本场获得的 BEM。
- BEM 图标为金色大理石球上的 TapeOut 迷宫 T，由内嵌像素数据绘制；所有位置都通过 drawBemIcon() 绘制，之后可只改这一个函数换成正式 logo。

| 武器 Weapon | 等级 Tier | 价格 BEM | 效果 Effect | 解锁 Unlock |
|---|---|---|---|---|
| 电路短刃 Circuit Dagger | 普通 Common | 120 | 移速 +8% · 攻击距离 -10% | – |
| 像素拳套 Pixel Knuckles | 普通 Common | 150 | 轻击伤害 +15% · 重击伤害 -12% | – |
| 数据短矛 Data Spear | 普通 Common | 190 | 攻击距离 +18% · 移速 -8% | – |
| 电路武士刀 Circuit Katana | 稀有 Rare | 360 | 攻击距离 +22% · 移速 -10% | LV.2 |
| 霓虹双节棍 Neon Nunchaku | 稀有 Rare | 420 | 轻击伤害 +18% · 特技伤害 -15% | – |
| 磁带链锤 Tape Reel Flail | 稀有 Rare | 500 | 重击伤害 +20% · 轻击伤害 -15% | LV.3 |
| OKB 重锤 OKB Hammer | 稀有 Rare | 560 | 重击伤害 +25% · 移速 -12% | LV.4 |
| 等离子拳套 Plasma Gauntlets | 史诗 Epic | 900 | 特技命中吸血 18% · 轻击伤害 -12% | LV.5 |
| 龙焰刃 Dragon Blade | 史诗 Epic | 1050 | 能量获取 +25% · 重击伤害 -10% | 用塔姆吉德获胜 1 次 |
| 量子手里剑 Quantum Shuriken | 史诗 Epic | 1200 | 特技伤害 +18% · 轻击伤害 -10% | LV.6 |
| 全息长枪 Holo Lance | 史诗 Epic | 1350 | 攻击距离 +30% · 移速 -15% | LV.7 |
| 创世磁带刃 Genesis Tape Blade | 传说 Legendary | 2200 | 能量获取 +35% · 轻击伤害 -12% | LV.8 |
| 超频龙牙 Overclock Dragon Fang | 传说 Legendary | 2500 | 重击伤害 +28% · 移速 -14% · 攻击距离 +8% | LV.9 |
| 像素王冠刃 Pixel Crown Saber | 传说 Legendary | 2800 | 超必杀伤害 +20% · 重击伤害 -10% · 轻击伤害 -5% | LV.10 |

## 🎬 游戏预览 / Preview

<p align="center"><a href="https://0xweb3ti.github.io/blade-circuit/blade/"><img src="docs/thumbnail.jpg" alt="BLADE CIRCUIT gameplay preview" width="720"></a></p>
<p align="center"><sub>点击图片开玩 / Click to play</sub></p>

## 🎮 操作说明 / Controls
- **Mobile / 手机端**: 屏幕左下方向键（支持滑动）+ 右下 轻击 / 重击 / 特技 / 超必杀
- **1P Keyboard**: 方向键移动（双击 / Shift 冲刺）· ↑ 跳跃 · ↓ 防御 · `J/Z` 轻击 · `K/X` 重击 · `L/C` 特技 · `U/Space/V` 超必杀（支持 WASD）
- **2P Local**: P1 `WASD + J/K/L/U` ｜ P2 方向键 + `, . / Enter`（或小键盘 `1/2/3/0`）

---

## ⛓ 架构与链上可验证对战 / Architecture & On-Chain Duels (X Layer + TapeOut)

为了解决好友挑战“结果自报”的信任问题，BLADE CIRCUIT 新增了可选的 **X Layer + TapeOut 链上可验证对战层**（不连接钱包仍可 100% 离线畅玩，键盘和手机操作完全不变，且不改动 TapeTape 服务号网络/密钥配置）：

- **TapeOut 链上裁判电路 (`BladeDuelJudge`)**：由 **133 个 NAND 门（0 LATCH、931 字节）** 组成的纯组合逻辑电路，通过 `CircuitFactory.createCPU` 部署在专属 **BLADE CIRCUIT** 处理器上。
  - 输入 8 位：双方 Best-of-3 局分 `(aMy, aOpp, bMy, bOpp)`。
  - 输出 6 位：`valid`（严格校验 2-0 / 2-1 / 1-2 / 0-2 合法局分）、`winA`、`winB`、`eloTier`（对应 0 / 16 / 20 / 24 ELO 分差）。
  - 任何人都可以通过公开 RPC 免费调用 `ICPU.eval` 在浏览器中复验每一场对战。
- **X Layer 竞技场合约 (`contracts/BladeCircuitArena.sol`)**：
  - `settleDuel` 校验双方 EIP-712 离线签名（防止伪造与重放），并在交易内**实时调用 `ICPU(cpu).eval`** 判定胜负，更新链上 ELO 与战队积分榜（胜 +30 / 平 +10）。
  - `recordDaily` 通过同一电路校验每日挑战合法性（每人每天 1 次，战队 +5 分）。
- **已部署到 X Layer 主网（Chain 196）**：
  - CircuitFactory：`0x1f09DAeFA827f02CBb40967cc91b259763760761` ([OKLink](https://www.oklink.com/xlayer/address/0x1f09DAeFA827f02CBb40967cc91b259763760761))
  - BLADE CIRCUIT 处理器 CPU（#514）：`0x70959176dae65d04b3e201d5c98fc66b8954fab9` ([OKLink](https://www.oklink.com/xlayer/address/0x70959176dae65d04b3e201d5c98fc66b8954fab9))
  - Transistors：`0xc6757b454b7ab29ba32931ed6b983c667c910f4f` ([OKLink](https://www.oklink.com/xlayer/address/0xc6757b454b7ab29ba32931ed6b983c667c910f4f))
  - 裁判电路 Judge circuit：circuitId `1`，磁带名 **`1.2.514.tape`**
  - BladeCircuitArena：`0x87FCC1a3739E0e1C7BDaB9be8515b26442436c28` ([OKLink](https://www.oklink.com/xlayer/address/0x87FCC1a3739E0e1C7BDaB9be8515b26442436c28))
  - 地址清单见 `deployments/xlayer.json`。

- **零私钥网页部署器 (`docs/deploy/index.html`)**：支持 OKX Wallet / MetaMask，逐步完成 `createCPU` → 铸造 133 NAND → `tapeout` → 部署 `BladeCircuitArena` → 免费 `ICPU.eval` 校验，每步自动本地保存进度可断点续传。

To replace self-reported duel results with verifiable on-chain proof while keeping offline/no-wallet play identical and untouched:

- **TapeOut Judge Circuit (`BladeDuelJudge`, `scripts/build-circuit.mjs`)**: A combinational **133-NAND, 0-LATCH (931-byte)** TAP-02 netlist taped out on a dedicated **BLADE CIRCUIT** processor on X Layer (Chain 196). Exhaustively verified across all 256 possible 8-bit inputs.
- **Arena Contract (`contracts/BladeCircuitArena.sol`)**: Verifies dual EIP-712 player signatures, evaluates `BladeDuelJudge` **live on-chain via `ICPU.eval`**, and records ELO ratings, streaks, and Clan points on X Layer.
- **Live deployment (X Layer mainnet, chain 196)**:
  - CircuitFactory: `0x1f09DAeFA827f02CBb40967cc91b259763760761` ([OKLink](https://www.oklink.com/xlayer/address/0x1f09DAeFA827f02CBb40967cc91b259763760761))
  - BLADE CIRCUIT processor (CPU #514): `0x70959176dae65d04b3e201d5c98fc66b8954fab9` ([OKLink](https://www.oklink.com/xlayer/address/0x70959176dae65d04b3e201d5c98fc66b8954fab9))
  - Transistors: `0xc6757b454b7ab29ba32931ed6b983c667c910f4f` ([OKLink](https://www.oklink.com/xlayer/address/0xc6757b454b7ab29ba32931ed6b983c667c910f4f))
  - Judge circuit: circuitId `1`, tape name **`1.2.514.tape`**
  - BladeCircuitArena: `0x87FCC1a3739E0e1C7BDaB9be8515b26442436c28` ([OKLink](https://www.oklink.com/xlayer/address/0x87FCC1a3739E0e1C7BDaB9be8515b26442436c28))
  - Addresses are also listed in `deployments/xlayer.json`.
- **How it works**: after a friend challenge, each player signs the duel result (EIP-712) in their wallet. Either player submits both signatures with **Settle on X Layer**. The arena checks the signatures, then calls the TapeOut judge circuit `1.2.514.tape` on-chain (`ICPU.eval`) to decide the winner and ELO change, and updates player ELO and clan points. Anyone can re-check a result for free with the **Verified by TapeOut circuit** button, which reads the circuit through public RPCs (`rpc.xlayer.tech`, fallback `xlayerrpc.okx.com`, `xlayer.drpc.org`). Reads and receipt checks never depend on the wallet own RPC; the wallet is only used to sign and send.

- **Zero-Private-Key Deployer (`docs/deploy/index.html`)**: Resumable static browser deployer for OKX Wallet / MetaMask with live OKB/BEM balance checks, explorer links, and a free `ICPU.eval` verification step.

## 🧪 本地测试 / Local Testing

```bash
# 运行完整单元测试与卡片规范校验 / Run full test suite
node tests/run.mjs

# 运行交互演示（含好友挑战、排行、再战与世界Boss）/ Run interactive demo
node try.mjs --demo

# 军械库与 BEM 测试（需要 playwright-core 与 Chrome）/ Armory & BEM tests (needs playwright-core and Chrome)
node tests/weapons.mjs
```

## 🔗 链接 / Links

- 🎮 **Play / 开始游戏:** https://0xweb3ti.github.io/blade-circuit/blade/
- 🌐 **DeWEB / TapeGit:** `tape://1425.2.265.tape` · https://tapegit.com/repo.html?r=1425.2.265
- 💬 **TapeTape 服务号 / Service Account:** BLADE CIRCUIT · 像素格斗 (directory: https://service.tapetape.org/list)
- 👤 **Author / 作者:** Tamjid · X [@0xweb3_ti](https://x.com/0xweb3_ti) · GitHub [@0xweb3ti](https://github.com/0xweb3ti)

## License

MIT © 2026 Tamjid (0xweb3ti). See [LICENSE](LICENSE).
