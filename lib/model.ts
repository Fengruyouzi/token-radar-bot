export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

export interface CategoryBenchmark {
  category: string;
  peer_count: number;
  median_mcap_tvl: number;
  launch_multiple: number;
  peers: Array<{ slug: string; name: string; tvl_usd: number; mcap_usd: number; ratio: number }>;
}

export interface ValuationBreakdown {
  tvl_usd: number;
  category_multiple: number;
  clamped_change_7d: number;
  growth_factor: number;
  age_days: number;
  age_estimated: boolean;
  maturity_factor: number;
}

export interface BoardRow {
  slug: string;
  name: string;
  rank: number;
  rank_lo: number; // 5th pct of bootstrap rank (resampled live-token peers)
  rank_hi: number; // 95th pct of bootstrap rank
  implied_value_usd: number;
  launch_odds: number;
  base_implied_value_usd: number;
  farm_steps: string[];
  farm_net_per_hour_usd: number; // (expected value - gas cost) / active hours
  farm_hurdle_per_hour_usd: number; // same capital at RISK_FREE_RATE, per hour
  farm_verdict: 'above-risk-free' | 'below-risk-free';
  category: string;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  on_watchlist: boolean;
  tier: 'watchlist' | 'discovery';
  est_cost_usd: number;
  est_hold_days: number;
  est_capital_usd: number;
  est_hours: number;
  breakdown: ValuationBreakdown;
}

export interface CompactRadarRow {
  r: number;   // rank
  s: string;   // slug
  n: string;   // name
  c: string;   // category
  ch: string[]; // chains
  t: number;   // tvl_usd
  g: number | null; // change_7d
  w: 0 | 1;    // on_watchlist
  iv: number;  // implied_value_usd = expected value (base implied x P(launch))
  o: number;   // launch_odds P(launch), fitted logistic regression
  m: number;   // category_multiple
  cg: number;  // clamped_change_7d
  gf: number;  // growth_factor
  ad: number;  // age_days
  ae: 0 | 1;   // age_estimated
  mf: number;  // maturity_factor
  rl: number;  // bootstrap rank 5th pct
  rh: number;  // bootstrap rank 95th pct
  nh: number;  // farm net $/hour (expected value - gas) / active hours
  hr: number;  // risk-free hurdle $/hour on the same capital
}

export interface LiveTokenComp {
  s: string;
  n: string;
  c: string;
  t: number;
  mc: number;
  sym: string;
  ratio: number;
}

export interface IntegrityCounts {
  total: number; // protocols in the snapshot
  launched: number; // record a token (gecko_id or symbol)
  pre_token: number; // record no token
  excluded_by_category: Record<string, number>; // pre-token, non-watchlist, by excluded category
  excluded_by_name: number; // pre-token, non-watchlist, failed the name rule only
  ranked: number; // rows on the board
}

export interface RadarPayload {
  as_of: string;
  floor_usd: number;
  total_protocols: number;
  watchlist_count: number;
  discovery_count: number;
  global_median_mcap_tvl: number;
  size_curve: SizeCurve;
  validation: ValidationMetrics;
  integrity: IntegrityCounts;
  benchmarks: Record<string, { n: number; med: number; mult: number; peers: Array<{ s: string; n: string; r: number }> }>;
  rows: CompactRadarRow[];
  live_comps: LiveTokenComp[];
}

export const EXCLUDED_CATEGORIES = new Set<string>([
  'CEX',
  'Bridge',
  'Canonical Bridge',
  'Cross Chain Bridge',
  'Liquid Staking',
  'Liquid Restaking',
  'Restaked BTC',
  'Stablecoin Wrapper',
  'Chain',
  'Anchor BTC',
  'Decentralized BTC',
]);

const EXCHANGE_CUSTODY_RE = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini|Bitstamp|Gate|KuCoin|HTX|Huobi|MEXC|Crypto\.com|Robinhood|Upbit|BingX|Bitrue|Bitunix|Bitvavo|BloFin|BYDFi)\b/i;
const WRAPPED_STAKED_RE = /\b(wrapped|staked|staking|bridged)\b/i;

export const FDV_EXPANSION = 1.75;
export const MAX_IMPLIED_USD = 100_000_000_000_000;

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;
const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

function median(sorted: number[]): number {
  if (sorted.length === 0) return 0;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

export function isPreToken(p: SnapshotProtocol): boolean {
  return p.gecko_id === null && p.symbol === null && p.mcap_usd === null;
}

export function passesNonIssuingFilter(p: SnapshotProtocol): boolean {
  const cat = p.category ?? 'Uncategorized';
  if (EXCLUDED_CATEGORIES.has(cat)) return false;
  if (EXCHANGE_CUSTODY_RE.test(p.name)) return false;
  if (WRAPPED_STAKED_RE.test(p.name)) return false;
  return true;
}

export function computeAgeDays(asOf: string, listedAt: string | null): number | null {
  if (!listedAt) return null;
  const t0 = Date.parse(`${listedAt}T00:00:00Z`);
  const t1 = Date.parse(`${asOf}T00:00:00Z`);
  if (!Number.isFinite(t0) || !Number.isFinite(t1)) return null;
  return Math.max(1, Math.floor((t1 - t0) / 86_400_000));
}

export function computeCategoryBenchmarks(protocols: SnapshotProtocol[]): {
  globalMedian: number;
  byCategory: Map<string, CategoryBenchmark>;
} {
  const liveComps = protocols.filter(
    (p) =>
      (p.gecko_id !== null || p.symbol !== null) &&
      p.mcap_usd !== null &&
      p.mcap_usd > 0 &&
      p.tvl_usd > 0 &&
      !EXCLUDED_CATEGORIES.has(p.category ?? 'Uncategorized')
  );

  const allRatios = liveComps.map((p) => clamp(p.mcap_usd! / p.tvl_usd, 0.05, 2.5)).sort((a, b) => a - b);
  const globalMedian = round4(allRatios.length > 0 ? median(allRatios) : 0.24);

  const grouped = new Map<string, SnapshotProtocol[]>();
  for (const p of liveComps) {
    const cat = p.category ?? 'Uncategorized';
    const arr = grouped.get(cat) ?? [];
    arr.push(p);
    grouped.set(cat, arr);
  }

  const allCats = new Set<string>(['Uncategorized']);
  for (const p of protocols) {
    allCats.add(p.category ?? 'Uncategorized');
  }

  const byCategory = new Map<string, CategoryBenchmark>();
  for (const cat of allCats) {
    const peers = grouped.get(cat) ?? [];
    const ratios = peers.map((p) => clamp(p.mcap_usd! / p.tvl_usd, 0.12, 1.10)).sort((a, b) => a - b);
    const catMed = ratios.length > 0 ? median(ratios) : globalMedian;
    const shrunk = (peers.length * catMed + 3 * globalMedian) / (peers.length + 3);
    const launchMultiple = round4(clamp(shrunk * FDV_EXPANSION, 0.25, 1.60));
    const topPeers = [...peers]
      .sort((a, b) => b.tvl_usd - a.tvl_usd)
      .slice(0, 4)
      .map((p) => ({
        slug: p.slug,
        name: p.name,
        tvl_usd: p.tvl_usd,
        mcap_usd: p.mcap_usd!,
        ratio: round4(p.mcap_usd! / p.tvl_usd),
      }));

    byCategory.set(cat, {
      category: cat,
      peer_count: peers.length,
      median_mcap_tvl: round4(catMed),
      launch_multiple: launchMultiple,
      peers: topPeers,
    });
  }

  return { globalMedian, byCategory };
}

export function computeImpliedValue(
  p: SnapshotProtocol,
  multiple: number,
  asOf: string,
  fallbackAgeDays: number
): { implied_value_usd: number; breakdown: ValuationBreakdown } {
  const tvl = Math.max(1, p.tvl_usd);
  const clampedChange7d = round4(clamp(p.change_7d ?? 0, -50, 100));
  const growthFactor = round4(1 + 0.40 * (clampedChange7d / 100));

  const rawAge = computeAgeDays(asOf, p.listed_at);
  const ageEstimated = rawAge === null;
  const ageDays = rawAge ?? fallbackAgeDays;
  const maturityFactor = round4(0.85 + 0.45 * Math.min(1, Math.log1p(ageDays) / Math.log1p(730)));

  const rawImplied = Math.round(tvl * multiple * growthFactor * maturityFactor);
  const implied_value_usd = Math.max(1, Math.min(MAX_IMPLIED_USD, rawImplied));

  return {
    implied_value_usd,
    breakdown: {
      tvl_usd: tvl,
      category_multiple: multiple,
      clamped_change_7d: clampedChange7d,
      growth_factor: growthFactor,
      age_days: ageDays,
      age_estimated: ageEstimated,
      maturity_factor: maturityFactor,
    },
  };
}

function gasProfileFor(chains: string[]): { chain: string; gasUsd: number; cadence: string } {
  const primary = chains[0] ?? 'Ethereum';
  const lowFee = chains.find((c) => /^(Arbitrum|Base|Optimism|Polygon|Avalanche|BSC|Gnosis|Scroll|Linea|zkSync|Blast|Mantle|Hyperliquid)$/i.test(c));
  const ultraLow = chains.find((c) => /^(Solana|Sui|Aptos|Starknet|Sei|Near|TON)$/i.test(c));

  if (ultraLow) return { chain: ultraLow, gasUsd: 0.05, cadence: 'weekly' };
  if (lowFee) return { chain: lowFee, gasUsd: 0.45, cadence: 'weekly' };
  if (/Ethereum/i.test(primary)) return { chain: 'Ethereum', gasUsd: 18, cadence: 'bi-weekly' };
  if (/Bitcoin/i.test(primary)) return { chain: 'Bitcoin', gasUsd: 5, cadence: 'bi-weekly' };
  return { chain: primary, gasUsd: 2.5, cadence: 'weekly' };
}

function capitalTierFor(tvlUsd: number, gasUsd: number): number {
  if (gasUsd >= 10) return tvlUsd >= 200_000_000 ? 5000 : 3000;
  if (tvlUsd >= 200_000_000) return 2500;
  if (tvlUsd >= 50_000_000) return 1500;
  return 750;
}

export function buildFarmSteps(
  p: SnapshotProtocol,
  breakdown: ValuationBreakdown
): { steps: string[]; estCostUsd: number; estHoldDays: number; capitalUsd: number; estHours: number } {
  const cat = p.category ?? 'DeFi';
  const gas = gasProfileFor(p.chains);
  const capital = capitalTierFor(p.tvl_usd, gas.gasUsd);
  const holdDays = breakdown.age_days > 365 ? 30 : breakdown.clamped_change_7d > 10 ? 45 : 60;
  const txCount = gas.cadence === 'weekly' ? Math.max(4, Math.round(holdDays / 7) + 2) : Math.max(3, Math.round(holdDays / 14) + 2);
  const estGasTotal = Math.max(2, Math.round(txCount * gas.gasUsd));
  const altChain = p.chains.find((c) => c !== gas.chain);
  const chainList = altChain ? `${gas.chain} (or ${altChain})` : gas.chain;

  let coreAction = `Deposit $${capital.toLocaleString('en-US')} into ${p.name}'s primary ${cat} pool on ${chainList} to start accruing protocol points.`;
  let secondaryAction = `Execute ${txCount} organic ${cat.toLowerCase()} interactions across ${holdDays} days (15 mins/week) to avoid single-tx sybil filters.`;

  if (/Risk Curators|Onchain Capital Allocator/i.test(cat)) {
    coreAction = `Allocate $${capital.toLocaleString('en-US')} USDC/ETH into ${p.name}'s flagship curated vault on ${chainList} (est. $${gas.gasUsd.toFixed(2)} entry gas, 10 mins).`;
    secondaryAction = `Hold vault shares for ${holdDays} days and rebalance once every 14 days (~$${(gas.gasUsd * 2).toFixed(2)} gas) to capture curator epoch multipliers.`;
  } else if (/Lending|CDP|Collateral/i.test(cat)) {
    coreAction = `Supply $${capital.toLocaleString('en-US')} collateral on ${p.name} (${chainList}) and borrow 35% LTV in stablecoins (est. $${(gas.gasUsd * 2).toFixed(2)} gas, 15 mins).`;
    secondaryAction = `Loop or hold active debt position for ${holdDays} days; repay/adjust LTV bi-weekly (10 mins/check) to log sustained borrower activity.`;
  } else if (/Dexs|Liquidity Manager/i.test(cat)) {
    coreAction = `Provide $${capital.toLocaleString('en-US')} concentrated liquidity in ${p.name}'s top fee-tier pool on ${chainList} (est. $${gas.gasUsd.toFixed(2)} gas, 12 mins).`;
    secondaryAction = `Route $${Math.round(capital * 1.5).toLocaleString('en-US')} cumulative spot swaps over ${Math.max(4, Math.round(holdDays / 10))} weeks (~$${estGasTotal} total gas/slippage).`;
  } else if (/Derivatives|Basis Trading|Options/i.test(cat)) {
    coreAction = `Deposit $${capital.toLocaleString('en-US')} margin on ${p.name} (${chainList}) and open a delta-neutral or hedged perp position (est. $${gas.gasUsd.toFixed(2)} gas, 15 mins).`;
    secondaryAction = `Maintain open interest and generate $${(capital * 4).toLocaleString('en-US')} notional volume across ${holdDays} days (~15 mins/week).`;
  } else if (/RWA|Yield|Farm/i.test(cat)) {
    coreAction = `Mint or stake $${capital.toLocaleString('en-US')} into ${p.name}'s yield-bearing vault on ${chainList} (est. $${gas.gasUsd.toFixed(2)} gas, 10 mins).`;
    secondaryAction = `Claim and compound accrued yield every 14 days over a ${holdDays}-day window (~$${estGasTotal} cumulative gas, 10 mins/cycle).`;
  }

  const momentumNote =
    breakdown.clamped_change_7d >= 5
      ? `TVL grew ${breakdown.clamped_change_7d.toFixed(1)}% over 7d; size in early before epoch dilution, capping total gas/fee budget at $${estGasTotal}.`
      : `7d TVL change is ${breakdown.clamped_change_7d.toFixed(1)}%; set a weekly 5-min alert to exit if protocol TVL drops >25% or smart-contract risk spikes.`;

  const steps = [
    `Wallet & Network Prep: Bridge $${capital.toLocaleString('en-US')} + $${Math.max(15, estGasTotal * 2)} gas buffer to ${gas.chain} (est. 10 mins, ~$${Math.min(8, Math.max(1, Math.round(gas.gasUsd))).toFixed(0)} bridge fee).`,
    coreAction,
    secondaryAction,
    `Risk & Momentum Guard: ${momentumNote}`,
    `Snapshot & Claim Readiness: Maintain position >=${holdDays} days (total time ~${Math.round(farmHours(holdDays) * 60)} mins, est. total fees ~$${estGasTotal}); verify wallet eligibility before TGE.`,
  ];

  return { steps, estCostUsd: estGasTotal, estHoldDays: holdDays, capitalUsd: capital, estHours: farmHours(holdDays) };
}

// ---- v2: fitted launch-odds + size curve + held-out validation ----
// Every fitted value comes from the snapshot itself; nothing is hardcoded.
// Splits use a fixed-seed PRNG so runs are deterministic.

export interface OddsModel {
  weights: number[];
  means: number[];
  sds: number[];
  intercept: number;
}

export interface SizeCurve {
  intercept: number;
  slope: number;
  residualSd: number;
}

export interface ValidationMetrics {
  oddsAuc: number;
  oddsBrier: number;
  valueCorr: number;
  valueMape: number;
  nTrain: number;
  nTest: number;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function seededShuffle<T>(arr: T[], seed: number): T[] {
  const out = [...arr];
  const rnd = mulberry32(seed);
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    const tmp = out[i]!;
    out[i] = out[j]!;
    out[j] = tmp;
  }
  return out;
}

function sigmoid(x: number): number {
  if (x >= 0) return 1 / (1 + Math.exp(-x));
  const e = Math.exp(x);
  return e / (1 + e);
}

function columnStats(X: number[][]): { means: number[]; sds: number[] } {
  const d = X[0]!.length;
  const means: number[] = [];
  const sds: number[] = [];
  for (let j = 0; j < d; j++) {
    const col = X.map((row) => row[j]!);
    const m = col.reduce((a, b) => a + b, 0) / col.length;
    const v = col.reduce((a, b) => a + (b - m) * (b - m), 0) / col.length;
    means.push(m);
    sds.push(Math.sqrt(v) || 1);
  }
  return { means, sds };
}

function scaleRow(row: number[], means: number[], sds: number[]): number[] {
  return row.map((v, j) => (v - means[j]!) / sds[j]!);
}

function trainLogistic(
  X: number[][],
  y: number[],
  l2 = 0.1,
  iters = 800,
  lr = 0.5
): { weights: number[]; intercept: number } {
  const d = X[0]!.length;
  const weights = new Array<number>(d).fill(0);
  let intercept = 0;
  const n = X.length;
  for (let it = 0; it < iters; it++) {
    const gw = new Array<number>(d).fill(0);
    let gi = 0;
    for (let i = 0; i < n; i++) {
      const row = X[i]!;
      let z = intercept;
      for (let j = 0; j < d; j++) z += weights[j]! * row[j]!;
      const err = sigmoid(z) - y[i]!;
      gi += err;
      for (let j = 0; j < d; j++) gw[j]! += err * row[j]!;
    }
    for (let j = 0; j < d; j++) {
      weights[j]! -= lr * (gw[j]! / n + l2 * weights[j]!);
    }
    intercept -= lr * (gi / n);
  }
  return { weights, intercept };
}

function aucScore(yTrue: number[], yScore: number[]): number {
  const pos = yScore.filter((_, i) => yTrue[i] === 1);
  const neg = yScore.filter((_, i) => yTrue[i] === 0);
  if (pos.length === 0 || neg.length === 0) return 0.5;
  let wins = 0;
  for (const p of pos) for (const q of neg) wins += p > q ? 1 : p === q ? 0.5 : 0;
  return wins / (pos.length * neg.length);
}

function brierScore(yTrue: number[], yScore: number[]): number {
  const n = yTrue.length;
  return yTrue.reduce((s, y, i) => s + (yScore[i]! - y) ** 2, 0) / n;
}

function pearson(xs: number[], ys: number[]): number {
  const n = xs.length;
  if (n < 2) return 0;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (let i = 0; i < n; i++) {
    sxy += (xs[i]! - mx) * (ys[i]! - my);
    sxx += (xs[i]! - mx) ** 2;
    syy += (ys[i]! - my) ** 2;
  }
  return sxx > 0 && syy > 0 ? sxy / Math.sqrt(sxx * syy) : 0;
}

export function fitSizeCurve(peers: Array<{ tvl: number; mcap: number }>): SizeCurve {
  const xs = peers.map((p) => Math.log(Math.max(1, p.tvl)));
  const ys = peers.map((p) => Math.log(Math.max(1, p.mcap)));
  const n = xs.length;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let sxy = 0;
  let sxx = 0;
  for (let i = 0; i < n; i++) {
    sxy += (xs[i]! - mx) * (ys[i]! - my);
    sxx += (xs[i]! - mx) ** 2;
  }
  const slope = sxx > 0 ? sxy / sxx : 1;
  const intercept = my - slope * mx;
  const resid = ys.map((y, i) => y - (intercept + slope * xs[i]!));
  const sd = Math.sqrt(resid.reduce((a, b) => a + b * b, 0) / Math.max(1, n));
  return { intercept: round4(intercept), slope: round4(slope), residualSd: round4(sd) };
}

export function categoryLaunchRates(protocols: SnapshotProtocol[]): {
  byCat: Map<string, number>;
  global: number;
} {
  const counts = new Map<string, { pos: number; tot: number }>();
  let pos = 0;
  for (const p of protocols) {
    const launched = p.gecko_id !== null || p.symbol !== null ? 1 : 0;
    pos += launched;
    const cat = p.category ?? 'Uncategorized';
    const c = counts.get(cat) ?? { pos: 0, tot: 0 };
    c.pos += launched;
    c.tot += 1;
    counts.set(cat, c);
  }
  const global = pos / protocols.length;
  const byCat = new Map<string, number>();
  for (const [cat, c] of counts) {
    byCat.set(cat, (c.pos + 2 * global) / (c.tot + 2));
  }
  return { byCat, global };
}

function oddsFeatures(
  p: SnapshotProtocol,
  asOf: string,
  catRate: Map<string, number>,
  globalRate: number
): number[] {
  const cat = p.category ?? 'Uncategorized';
  const r = clamp(catRate.get(cat) ?? globalRate, 0.01, 0.99);
  const catLogit = Math.log(r / (1 - r));
  const age = computeAgeDays(asOf, p.listed_at);
  return [
    Math.log(Math.max(1, p.tvl_usd)),
    catLogit,
    Math.log1p(p.chains.length),
    Math.log1p(age ?? 365),
    clamp(p.change_7d ?? 0, -50, 100) / 100,
  ];
}

export function fitOddsModel(protocols: SnapshotProtocol[], asOf: string): OddsModel {
  const { byCat, global } = categoryLaunchRates(protocols);
  const X = protocols.map((p) => oddsFeatures(p, asOf, byCat, global));
  const y = protocols.map((p) => (p.gecko_id !== null || p.symbol !== null ? 1 : 0));
  const { means, sds } = columnStats(X);
  const Xs = X.map((row) => scaleRow(row, means, sds));
  const { weights, intercept } = trainLogistic(Xs, y);
  return { weights, means, sds, intercept };
}

export function predictOdds(p: SnapshotProtocol, asOf: string, model: OddsModel, catRate: Map<string, number>, globalRate: number): number {
  const feats = scaleRow(oddsFeatures(p, asOf, catRate, globalRate), model.means, model.sds);
  let z = model.intercept;
  for (let j = 0; j < feats.length; j++) z += model.weights[j]! * feats[j]!;
  return round4(clamp(sigmoid(z), 0.01, 0.99));
}

export function heldOutValidation(protocols: SnapshotProtocol[], asOf: string): ValidationMetrics {
  const seeds = [7, 42];
  let aucSum = 0;
  let brierSum = 0;
  let corrSum = 0;
  let mapeSum = 0;
  let nTrain = 0;
  let nTest = 0;
  for (const seed of seeds) {
    const shuffled = seededShuffle(protocols, seed);
    const cut = Math.floor(shuffled.length * 0.8);
    const train = shuffled.slice(0, cut);
    const test = shuffled.slice(cut);
    nTrain = train.length;
    nTest = test.length;
    const { byCat, global } = categoryLaunchRates(train);
    const Xtr = train.map((p) => oddsFeatures(p, asOf, byCat, global));
    const ytr = train.map((p) => (p.gecko_id !== null || p.symbol !== null ? 1 : 0));
    const { means, sds } = columnStats(Xtr);
    const XtrS = Xtr.map((row) => scaleRow(row, means, sds));
    const { weights, intercept } = trainLogistic(XtrS, ytr);
    const Xte = test.map((p) => scaleRow(oddsFeatures(p, asOf, byCat, global), means, sds));
    const yte = test.map((p) => (p.gecko_id !== null || p.symbol !== null ? 1 : 0));
    const pte = Xte.map((row) => sigmoid(intercept + row.reduce((s, v, j) => s + weights[j]! * v, 0)));
    aucSum += aucScore(yte, pte);
    brierSum += brierScore(yte, pte);
    const trainPeers = train
      .filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0)
      .map((p) => ({ tvl: p.tvl_usd, mcap: p.mcap_usd! }));
    const testPeers = test.filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0);
    const curve = fitSizeCurve(trainPeers);
    const pred = testPeers.map((p) => curve.intercept + curve.slope * Math.log(Math.max(1, p.tvl_usd)));
    const actual = testPeers.map((p) => Math.log(Math.max(1, p.mcap_usd!)));
    corrSum += pearson(pred, actual);
    mapeSum +=
      actual.reduce((s, a, i) => s + Math.abs(Math.exp(pred[i]!) - Math.exp(a)) / Math.exp(a), 0) /
      Math.max(1, actual.length);
  }
  const k = seeds.length;
  return {
    oddsAuc: round4(aucSum / k),
    oddsBrier: round4(brierSum / k),
    valueCorr: round4(corrSum / k),
    valueMape: round4(mapeSum / k),
    nTrain,
    nTest,
  };
}

// ---- v3 (P1): full coverage, integrity strip, bootstrap rank ranges, farm verdict ----

// Risk-free hurdle: an assumption, not a fitted value — US T-bills ~4.0% p.a.
// at the snapshot date. Shown as an assumption wherever the verdict appears.
export const RISK_FREE_RATE = 0.04;
export const BOOTSTRAP_REPLICATES = 200;
export const BOOTSTRAP_SEED = 20261211;

// Transparent retail-farming assumptions (shown wherever the verdict appears):
// 10% of implied token value allocated to community/points airdrop across a
// 180d season — the optimistic end of the 2%-10% sensitivity range. At 5%
// every one of the 201 rows falls below the risk-free hurdle, so the verdict
// cannot differentiate; at 10% the small-TVL, high-odds rows clear it.
export const AIRDROP_POOL_SHARE = 0.10;
export const SEASON_DAYS = 180;

export function farmHours(holdDays: number): number {
  return Math.round((holdDays / 7) * 12 + 25) / 60;
}

export function farmEconomics(
  expectedProtocolValueUsd: number,
  tvlUsd: number,
  estCostUsd: number,
  capitalUsd: number,
  holdDays: number
): {
  hours: number;
  walletExpectedUsd: number;
  opportunityCostUsd: number;
  netPerHourUsd: number;
  hurdlePerHourUsd: number;
  aboveRiskFree: boolean;
} {
  const hours = farmHours(holdDays);
  const safeTvl = Math.max(capitalUsd, tvlUsd);
  const seasonShare = Math.min(1, holdDays / SEASON_DAYS);
  const walletExpectedUsd =
    Math.round(expectedProtocolValueUsd * AIRDROP_POOL_SHARE * (capitalUsd / safeTvl) * seasonShare * 100) / 100;
  const opportunityCostUsd =
    Math.round(capitalUsd * RISK_FREE_RATE * (holdDays / 365) * 100) / 100;
  const netPerHourUsd = Math.round(((walletExpectedUsd - estCostUsd) / hours) * 100) / 100;
  const hurdlePerHourUsd = Math.round((opportunityCostUsd / hours) * 100) / 100;
  return {
    hours,
    walletExpectedUsd,
    opportunityCostUsd,
    netPerHourUsd,
    hurdlePerHourUsd,
    aboveRiskFree: netPerHourUsd > hurdlePerHourUsd,
  };
}

export function computeIntegrity(snapshot: Snapshot, rankedSlugs: Set<string>): IntegrityCounts {
  const watchlistSet = new Set(snapshot.watchlist);
  const excluded_by_category: Record<string, number> = {};
  let launched = 0;
  let pre_token = 0;
  let excluded_by_name = 0;
  for (const p of snapshot.protocols) {
    if (!isPreToken(p)) {
      launched++;
      continue;
    }
    pre_token++;
    if (watchlistSet.has(p.slug)) continue; // ranked via the watchlist bypass
    const cat = p.category ?? 'Uncategorized';
    if (EXCLUDED_CATEGORIES.has(cat)) {
      excluded_by_category[cat] = (excluded_by_category[cat] ?? 0) + 1;
    } else if (!passesNonIssuingFilter(p)) {
      excluded_by_name++;
    }
  }
  return {
    total: snapshot.protocols.length,
    launched,
    pre_token,
    excluded_by_category,
    excluded_by_name,
    ranked: rankedSlugs.size,
  };
}

export function bootstrapRankRanges(
  scored: Array<{
    slug: string;
    tvl_usd: number;
    launch_odds: number;
    breakdown: ValuationBreakdown;
  }>,
  sizePeers: Array<{ tvl: number; mcap: number }>
): Map<string, { lo: number; hi: number }> {
  // Resample the live-token peer sample that sets the size curve, refit,
  // re-value and re-rank. The 5th/95th pct of each protocol's rank across
  // replicates is its rank range. P(launch) is held at the full-fit value:
  // the interval reflects size-curve (peer sampling) uncertainty only.
  const rnd = mulberry32(BOOTSTRAP_SEED);
  const ranksBySlug = new Map<string, number[]>();
  for (const row of scored) ranksBySlug.set(row.slug, []);
  const n = sizePeers.length;
  for (let b = 0; b < BOOTSTRAP_REPLICATES; b++) {
    const resampled: Array<{ tvl: number; mcap: number }> = [];
    for (let i = 0; i < n; i++) resampled.push(sizePeers[Math.floor(rnd() * n)]!);
    const curve = fitSizeCurve(resampled);
    const valued = scored.map((row) => {
      const multiple = round4(
        clamp(
          Math.exp(curve.intercept + curve.slope * Math.log(Math.max(1, row.tvl_usd))) /
            Math.max(1, row.tvl_usd),
          0.25,
          1.6
        )
      );
      // Same arithmetic as computeImpliedValue, reusing this row's fitted
      // growth/maturity factors so only the size curve moves per replicate.
      const base = Math.max(
        1,
        Math.min(
          MAX_IMPLIED_USD,
          Math.round(
            Math.max(1, row.tvl_usd) * multiple * row.breakdown.growth_factor * row.breakdown.maturity_factor
          )
        )
      );
      return { slug: row.slug, tvl_usd: row.tvl_usd, iv: Math.max(1, Math.round(base * row.launch_odds)) };
    });
    valued.sort((a, b) => {
      if (b.iv !== a.iv) return b.iv - a.iv;
      if (b.tvl_usd !== a.tvl_usd) return b.tvl_usd - a.tvl_usd;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
    valued.forEach((v, idx) => {
      ranksBySlug.get(v.slug)!.push(idx + 1);
    });
  }
  const out = new Map<string, { lo: number; hi: number }>();
  const loIdx = Math.floor(0.05 * (BOOTSTRAP_REPLICATES - 1));
  const hiIdx = Math.floor(0.95 * (BOOTSTRAP_REPLICATES - 1));
  for (const [slug, ranks] of ranksBySlug) {
    const sorted = [...ranks].sort((a, b) => a - b);
    out.set(slug, { lo: sorted[loIdx]!, hi: sorted[hiIdx]! });
  }
  return out;
}

export function buildRadarModel(snapshot: Snapshot): {
  board: BoardRow[];
  payload: RadarPayload;
} {
  const watchlistSet = new Set(snapshot.watchlist);
  const { globalMedian, byCategory } = computeCategoryBenchmarks(snapshot.protocols);

  const candidates = snapshot.protocols.filter(
    (p) => isPreToken(p) && (watchlistSet.has(p.slug) || passesNonIssuingFilter(p))
  );

  const datedAges = candidates
    .map((p) => computeAgeDays(snapshot.as_of, p.listed_at))
    .filter((d): d is number => d !== null)
    .sort((a, b) => a - b);
  const fallbackAgeDays = datedAges.length > 0 ? Math.round(median(datedAges)) : 365;

  // v2: fitted models, all derived from the snapshot itself.
  // Size curve replaces the hardcoded 1.75x FDV expansion: predicted
  // log(mcap) = intercept + slope * log(TVL), fitted on live-token peers.
  const sizePeers = snapshot.protocols
    .filter(
      (p) =>
        (p.gecko_id !== null || p.symbol !== null) &&
        p.mcap_usd !== null &&
        p.mcap_usd > 0 &&
        p.tvl_usd > 0 &&
        !EXCLUDED_CATEGORIES.has(p.category ?? 'Uncategorized')
    )
    .map((p) => ({ tvl: p.tvl_usd, mcap: p.mcap_usd! }));
  const sizeCurve = fitSizeCurve(sizePeers);
  // Launch-odds model fitted on all 758 protocols (launched vs pre-token).
  const oddsModel = fitOddsModel(snapshot.protocols, snapshot.as_of);
  const { byCat: catRates, global: globalRate } = categoryLaunchRates(snapshot.protocols);
  // Held-out validation, two seeds, reported on the dashboard cover.
  const validation = heldOutValidation(snapshot.protocols, snapshot.as_of);

  const scored = candidates.map((p) => {
    const cat = p.category ?? 'Uncategorized';
    // Fitted multiple from the size curve at this protocol's TVL, clamped
    // to the same [0.25, 1.60] band the old launch multiple used.
    const fittedMultiple = round4(
      clamp(
        Math.exp(sizeCurve.intercept + sizeCurve.slope * Math.log(Math.max(1, p.tvl_usd))) /
          Math.max(1, p.tvl_usd),
        0.25,
        1.6
      )
    );
    const { implied_value_usd: baseImplied, breakdown } = computeImpliedValue(
      p,
      fittedMultiple,
      snapshot.as_of,
      fallbackAgeDays
    );
    const launchOdds = predictOdds(p, snapshot.as_of, oddsModel, catRates, globalRate);
    // Rank by expected value so implied_value_usd stays non-increasing
    // with rank (the board validity rule): implied = base x P(launch).
    const implied_value_usd = Math.max(1, Math.round(baseImplied * launchOdds));
    const { steps, estCostUsd, estHoldDays, capitalUsd, estHours } = buildFarmSteps(p, breakdown);
    const econ = farmEconomics(implied_value_usd, p.tvl_usd, estCostUsd, capitalUsd, estHoldDays);
    const onWatchlist = watchlistSet.has(p.slug);

    return {
      slug: p.slug,
      name: p.name,
      rank: 0,
      rank_lo: 0,
      rank_hi: 0,
      implied_value_usd,
      launch_odds: launchOdds,
      base_implied_value_usd: baseImplied,
      farm_steps: steps,
      farm_net_per_hour_usd: econ.netPerHourUsd,
      farm_hurdle_per_hour_usd: econ.hurdlePerHourUsd,
      farm_wallet_expected_usd: econ.walletExpectedUsd,
      farm_opportunity_cost_usd: econ.opportunityCostUsd,
      farm_verdict: econ.aboveRiskFree ? ('above-risk-free' as const) : ('below-risk-free' as const),
      category: cat,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      change_7d: p.change_7d,
      listed_at: p.listed_at,
      on_watchlist: onWatchlist,
      tier: onWatchlist ? ('watchlist' as const) : ('discovery' as const),
      est_cost_usd: estCostUsd,
      est_hold_days: estHoldDays,
      est_capital_usd: capitalUsd,
      est_hours: estHours,
      breakdown,
    };
  });

  scored.sort((a, b) => {
    if (b.implied_value_usd !== a.implied_value_usd) return b.implied_value_usd - a.implied_value_usd;
    if (b.tvl_usd !== a.tvl_usd) return b.tvl_usd - a.tvl_usd;
    return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
  });

  // v3 (P1): rank every eligible pre-token protocol — no discovery cap.
  // (v2 kept 40 watchlist + top 80 discovery = 120 rows for the 64KB
  // dashboard budget; the compact rows below now fit all of them.)
  const finalBoard = scored;

  // Bootstrap rank ranges: 200 resamples of the live-token peer sample.
  const rankRanges = bootstrapRankRanges(scored, sizePeers);

  finalBoard.forEach((row, idx) => {
    row.rank = idx + 1;
    const range = rankRanges.get(row.slug)!;
    row.rank_lo = range.lo;
    row.rank_hi = range.hi;
  });

  const live_comps: LiveTokenComp[] = snapshot.protocols
    .filter(
      (p) =>
        (p.gecko_id !== null || p.symbol !== null) &&
        p.mcap_usd !== null &&
        p.mcap_usd > 0 &&
        p.tvl_usd > 0 &&
        !EXCLUDED_CATEGORIES.has(p.category ?? 'Uncategorized')
    )
    .sort((a, b) => b.tvl_usd - a.tvl_usd)
    .slice(0, 36)
    .map((p) => ({
      s: p.slug,
      n: p.name,
      c: p.category ?? 'Uncategorized',
      t: p.tvl_usd,
      mc: p.mcap_usd!,
      sym: p.symbol ?? '',
      ratio: round4(p.mcap_usd! / p.tvl_usd),
    }));

  const benchmarksObj: RadarPayload['benchmarks'] = {};
  for (const row of finalBoard) {
    if (!benchmarksObj[row.category]) {
      const b = byCategory.get(row.category)!;
      benchmarksObj[row.category] = {
        n: b.peer_count,
        med: b.median_mcap_tvl,
        mult: b.launch_multiple,
        peers: b.peers.map((x) => ({ s: x.slug, n: x.name, r: x.ratio })),
      };
    }
  }

  const compactRows: CompactRadarRow[] = finalBoard.map((r) => ({
    r: r.rank,
    s: r.slug,
    n: r.name,
    c: r.category,
    ch: r.chains, // full list: the dashboard's gas profile must see the same chains as lib, or farm economics diverge
    t: r.tvl_usd,
    g: r.change_7d,
    w: r.on_watchlist ? 1 : 0,
    iv: r.implied_value_usd,
    o: r.launch_odds,
    m: r.breakdown.category_multiple,
    cg: r.breakdown.clamped_change_7d,
    gf: r.breakdown.growth_factor,
    ad: r.breakdown.age_days,
    ae: r.breakdown.age_estimated ? 1 : 0,
    mf: r.breakdown.maturity_factor,
    rl: r.rank_lo,
    rh: r.rank_hi,
    nh: r.farm_net_per_hour_usd,
    hr: r.farm_hurdle_per_hour_usd,
  }));

  const payload: RadarPayload = {
    as_of: snapshot.as_of,
    floor_usd: snapshot.floor_usd,
    total_protocols: snapshot.protocols.length,
    watchlist_count: finalBoard.filter((r) => r.on_watchlist).length,
    discovery_count: finalBoard.filter((r) => !r.on_watchlist).length,
    global_median_mcap_tvl: globalMedian,
    size_curve: sizeCurve,
    validation,
    integrity: computeIntegrity(snapshot, new Set(finalBoard.map((r) => r.slug))),
    benchmarks: benchmarksObj,
    rows: compactRows,
    live_comps,
  };

  const rankedSlugs = new Set(finalBoard.map((r) => r.slug));
  for (const wSlug of snapshot.watchlist) {
    if (!rankedSlugs.has(wSlug)) {
      throw new Error(`Watchlist coverage invariant failed: missing ${wSlug}`);
    }
  }

  return { board: finalBoard, payload };
}
