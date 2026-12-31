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

## 🎮 操作说明 / Controls
- **Mobile / 手机端**: 屏幕左下方向键（支持滑动）+ 右下 轻击 / 重击 / 特技 / 超必杀
- **1P Keyboard**: 方向键移动（双击 / Shift 冲刺）· ↑ 跳跃 · ↓ 防御 · `J/Z` 轻击 · `K/X` 重击 · `L/C` 特技 · `U/Space/V` 超必杀（支持 WASD）
- **2P Local**: P1 `WASD + J/K/L/U` ｜ P2 方向键 + `, . / Enter`（或小键盘 `1/2/3/0`）

---

## 🧪 本地测试 / Local Testing

```bash
# 运行完整单元测试与卡片规范校验 / Run full test suite
node tests/run.mjs

# 运行交互演示（含好友挑战、排行、再战与世界Boss）/ Run interactive demo
node try.mjs --demo
```

## License
MIT
