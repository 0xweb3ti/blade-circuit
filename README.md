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
