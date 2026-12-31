# BLADE CIRCUIT · 像素格斗

社交像素格斗 TapeTape 服务号 + DeWEB 游戏。A social pixel fighting game for the TapeOut ecosystem: a TapeTape Service Account (服务号) lobby plus a 27-fighter 2D pixel fighting game on DeWEB.

## 玩法 · How it works
- **⚔ 挑战好友 / Friend challenges**: create a code like `BC-9MG4`, send it to a friend. Both fight the same CPU opponent with the same seed, then send their result codes back to the bot. The bot decides the winner, updates ELO and rivalries, and pushes the result with a Rematch button.
- **📅 每日挑战 / Daily fight**: everyone gets the same opponent each day (resets 00:00 UTC+8), with a daily ranking.
- **🏆 排行榜 / Rankings**: ELO ladder and head-to-head records.
- **▶ 开始游戏 / Play**: opens the game inside TapeTape Square's in-app browser.

Results are friendly and self-reported by both players (友谊赛 · 双方自报), because the game runs in the player's browser.

## 结构 · Layout
| Path | What |
| --- | --- |
| `tapetape-service.json` | Service Account manifest (v1, `push: true`, no `net`, no `secrets`) |
| `bot.js`, `lib/` | Service Account bot (runs on TapeTape) |
| `icon.png` | Bot icon |
| `blade/index.html` | The game, single file, zero external URLs |
| `try.mjs` | Local chat tester (`node try.mjs`, or `node try.mjs --demo`) |
| `tests/run.mjs` | Test suite (`node tests/run.mjs`) |

## 本地运行 · Run locally
Node.js 22+:
```
node tests/run.mjs
node try.mjs
```
Open `blade/index.html` in a browser to play.

## 操作 · Controls
1P: Arrow keys move (double-tap or Shift to dash), ↑ jump, ↓ block, J/Z light, K/X heavy, L/C special, U/Space/V super.
2P local: P1 WASD + J/K/L/U, P2 Arrows + , . / Enter (or Numpad 1/2/3/0).

## 链接 · Links
- Game: https://0xweb3ti.github.io/blade-circuit/blade/
- TapeGit: https://tapegit.com/repo.html?r=1425.2.265
- Built by Tamjid ([@0xweb3_ti](https://x.com/0xweb3_ti))

## License
MIT
