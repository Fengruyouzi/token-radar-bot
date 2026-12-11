# token-radar-bot

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/Fengruyouzi/token-radar-bot/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/Fengruyouzi/token-radar-bot/reward.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Aegis Token Launch Radar: deterministic pre-token DeFi valuation engine (`TVL × HuberCatMultiple(TVL, Cat) × P(launch, recency-weighted 10-feature LOO IRLS logistic + Platt)`), costed multi-chain farm playbooks, and zero-network telemetry dashboard covering 100% of the 40-protocol watchlist plus 161 early-stage discovery candidates — **201 ranked of 758 protocols** (416 record a token, 141 excluded by category/name rule, see the integrity strip).

- **Rank ranges**: every rank carries a 5–95% bootstrap interval (200 resamples of the live-token peer sample that sets the size curve), e.g. rank #12 [9–18].
- **Farm verdict**: each protocol's playbook shows net $/active-hour (expected value minus gas, over the plan's active hours) against the risk-free hurdle — the same capital parked at 4.0% p.a. (T-bill assumption) — with an above/below verdict.
- **Dual validation**: 5-fold mother-protocol grouped CV + 70/30 & 80/20 temporal walk-forward (`listed_at` split) for both launch-odds and value models, with live-token peer baseline comparison.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../token-radar-01-kit/token-radar-01-kit/input/snapshot.json
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=gmery7nx&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
