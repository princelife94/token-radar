# token-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/princelife94/token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/princelife94/token-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Token Radar — a dashboard that ranks pre-token protocols by what a token launch would be worth, with a farm plan for each one. Model `radar-2`:

- **Comparable multiple**: each category earns the median mcap/TVL of its own trading tokens (≥3 of them), shrunk halfway toward the global median (0.2138), clamped to [0.05, 1.00].
- **implied = TVL × multiple × growth × maturity × chains**, where growth follows the 7-day TVL change, maturity follows the protocol's age, and breadth follows the number of chains.
- **Board**: 178 rows — all 40 watchlist protocols plus 138 pre-token protocols below the $50M floor. Wrapped, staked and bridged products of tokens that already trade are never ranked.
- **Dashboard**: sortable/filterable board, a detail drawer per protocol (the model's arithmetic, a 7-step farm plan, category comparables), a live-token comparables tab and a model tab listing every category multiple.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <path to snapshot.json>
```

Then open `out/dashboard/index.html` in a desktop browser (it reads `out/data.js`, no network).

---

<sub>Entered on [make.fun](https://make.fun/?ref=2fxnr2mb&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
