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
  value_model?: ValueModelSummary;
  odds_model?: { lam: number; pa: number; pb: number; max_se: number };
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

export const VALUATION_EXCLUDED_CATEGORIES = new Set<string>([
  ...EXCLUDED_CATEGORIES,
  'Staking Pool',
  'Restaking',
]);

const EXCHANGE_CUSTODY_RE = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini|Bitstamp|Gate|KuCoin|HTX|Huobi|MEXC|Crypto\.com|Robinhood|Upbit|BingX|Bitrue|Bitunix|Bitvavo|BloFin|BYDFi)\b/i;
const WRAPPED_STAKED_RE = /\b(wrapped|staked|staking|bridged)\b/i;

export const FDV_EXPANSION = 1.75;
export const MAX_IMPLIED_USD = 100_000_000_000_000;

const round1 = (n: number): number => Math.round(n * 10) / 10;
const round2 = (n: number): number => Math.round(n * 100) / 100;
const round3 = (n: number): number => Math.round(n * 1e3) / 1e3;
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

export function isLaunched(p: SnapshotProtocol): boolean {
  return !isPreToken(p);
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
  valueFactor: number;
  valueMape: number;
  wfOddsAuc: number;
  wfOddsBrier: number;
  wf70OddsAuc: number;
  wf70OddsBrier: number;
  wf80OddsAuc: number;
  wf80OddsBrier: number;
  wfValueCorr: number;
  wfValueFactor: number;
  wfBaselineFactor: number;
  nTrain: number;
  nTest: number;
}

export interface HuberScaleCurve {
  intercept: number;
  slope: number;
  interceptSe: number;
  slopeSe: number;
  sigmaMad: number;
  delta: number;
  nPeers: number;
  downweightedCount: number;
  globalLogRatio: number;
  catLogShifts: Map<string, number>;
}

export interface OddsFeatureStats {
  globalRate: number;
  catCounts: Map<string, { pos: number; tot: number }>;
  chainCounts: Map<string, { pos: number; tot: number }>;
  catTvlStats: Map<string, { mean: number; sd: number }>;
  medianAgeDays: number;
  meanLogAge: number;
  familyCounts: Map<string, number>;
}

export interface OddsModelV2 {
  weights: number[]; // [intercept, w1..w14]
  fisherSe: number[];
  means: number[];
  sds: number[];
  lambda: number;
  plattA: number;
  plattB: number;
  stats: OddsFeatureStats;
}

export interface HuberValueModel {
  beta: number[];
  se: number[];
  lambda: number;
  sigmaMad: number;
  delta: number;
  meanLogAge: number;
  fallbackAgeDays: number;
  globalLogRatio: number;
  catLogRatios: Map<string, number>;
  downweightedCount: number;
}

export interface ValueModelSummary {
  beta: number[];
  se: number[];
  lam: number;
  mad: number;
  clamped: number;
}

export interface ModelDiagnostics {
  cvOddsAuc: number;
  cvOddsBrier: number;
  wfOddsAuc: number;
  wfOddsBrier: number;
  wf70OddsAuc: number;
  wf70OddsBrier: number;
  wf80OddsAuc: number;
  wf80OddsBrier: number;
  cvValueCorr: number;
  cvValueFactor: number;
  wfValueCorr: number;
  wfValueFactor: number;
  wfBaselineFactor: number;
  top15DistinctMult: number;
  top10NonDegenerateRanks: number;
  aboveCount: number;
  belowCount: number;
  clampedCount: number;
  downweightedTop5: Array<{ slug: string; category: string; weight: number; logResid: number }>;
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

function solveLinearSystem(A: number[][], b: number[]): number[] {
  const d = b.length;
  const M = A.map((row, i) => [...row, b[i]!]);
  for (let col = 0; col < d; col++) {
    let pivotRow = col;
    let maxVal = Math.abs(M[col]![col]!);
    for (let r = col + 1; r < d; r++) {
      const v = Math.abs(M[r]![col]!);
      if (v > maxVal) {
        maxVal = v;
        pivotRow = r;
      }
    }
    if (pivotRow !== col) {
      const tmp = M[col]!;
      M[col] = M[pivotRow]!;
      M[pivotRow] = tmp;
    }
    let pivot = M[col]![col]!;
    if (Math.abs(pivot) < 1e-12) {
      pivot = pivot >= 0 ? 1e-9 : -1e-9;
      M[col]![col] = pivot;
    }
    for (let r = col + 1; r < d; r++) {
      const factor = M[r]![col]! / pivot;
      for (let c = col; c <= d; c++) {
        M[r]![c]! -= factor * M[col]![c]!;
      }
    }
  }
  const x = new Array<number>(d).fill(0);
  for (let i = d - 1; i >= 0; i--) {
    let sum = M[i]![d]!;
    for (let c = i + 1; c < d; c++) sum -= M[i]![c]! * x[c]!;
    x[i] = sum / M[i]![i]!;
  }
  return x;
}

function invertMatrix(A: number[][]): number[][] {
  const d = A.length;
  const M = A.map((row, i) => {
    const ext = new Array<number>(d).fill(0);
    ext[i] = 1;
    return [...row, ...ext];
  });
  for (let col = 0; col < d; col++) {
    let pivotRow = col;
    let maxVal = Math.abs(M[col]![col]!);
    for (let r = col + 1; r < d; r++) {
      const v = Math.abs(M[r]![col]!);
      if (v > maxVal) {
        maxVal = v;
        pivotRow = r;
      }
    }
    if (pivotRow !== col) {
      const tmp = M[col]!;
      M[col] = M[pivotRow]!;
      M[pivotRow] = tmp;
    }
    let pivot = M[col]![col]!;
    if (Math.abs(pivot) < 1e-12) {
      pivot = pivot >= 0 ? 1e-9 : -1e-9;
      M[col]![col] = pivot;
    }
    for (let c = 0; c < 2 * d; c++) M[col]![c]! /= pivot;
    for (let r = 0; r < d; r++) {
      if (r === col) continue;
      const factor = M[r]![col]!;
      for (let c = 0; c < 2 * d; c++) M[r]![c]! -= factor * M[col]![c]!;
    }
  }
  return M.map((row) => row.slice(d));
}

function fitWeightedRidge(X: number[][], y: number[], w: number[], lambda: number): number[] {
  const d = X[0]!.length;
  const XtWX: number[][] = Array.from({ length: d }, () => new Array<number>(d).fill(0));
  const XtWy = new Array<number>(d).fill(0);
  for (let i = 0; i < X.length; i++) {
    const row = X[i]!;
    const wi = w[i]!;
    const yi = y[i]!;
    for (let j = 0; j < d; j++) {
      const wXj = wi * row[j]!;
      XtWy[j]! += wXj * yi;
      for (let k = j; k < d; k++) {
        XtWX[j]![k]! += wXj * row[k]!;
      }
    }
  }
  for (let j = 0; j < d; j++) {
    for (let k = 0; k < j; k++) XtWX[j]![k] = XtWX[k]![j]!;
    if (j > 0) XtWX[j]![j]! += lambda;
  }
  return solveLinearSystem(XtWX, XtWy);
}

function buildValueDesignMatrix(
  peers: SnapshotProtocol[],
  asOf: string,
  looForTrain: boolean,
  extStats?: {
    fallbackAgeDays: number;
    meanLogAge: number;
    globalLogRatio: number;
    catLogRatios: Map<string, number>;
  }
): {
  X: number[][];
  y: number[];
  fallbackAgeDays: number;
  meanLogAge: number;
  globalLogRatio: number;
  catLogRatios: Map<string, number>;
} {
  const ages = peers
    .map((p) => computeAgeDays(asOf, p.listed_at))
    .filter((d): d is number => d !== null)
    .sort((a, b) => a - b);
  const fallbackAgeDays = extStats?.fallbackAgeDays ?? (ages.length > 0 ? Math.round(median(ages)) : 365);

  const logAges = peers.map((p) => {
    const raw = computeAgeDays(asOf, p.listed_at);
    return Math.log1p(raw ?? fallbackAgeDays);
  });
  const meanLogAge =
    extStats?.meanLogAge ?? (logAges.length > 0 ? logAges.reduce((a, b) => a + b, 0) / logAges.length : 0);

  const logRatios = peers.map((p) => Math.log(Math.max(1, p.mcap_usd!) / Math.max(1, p.tvl_usd)));
  const sortedGlobal = [...logRatios].sort((a, b) => a - b);
  const globalLogRatio = extStats?.globalLogRatio ?? (sortedGlobal.length > 0 ? median(sortedGlobal) : -1.4);

  const catBuckets = new Map<string, number[]>();
  for (let i = 0; i < peers.length; i++) {
    const cat = peers[i]!.category ?? 'Uncategorized';
    const arr = catBuckets.get(cat) ?? [];
    arr.push(logRatios[i]!);
    catBuckets.set(cat, arr);
  }
  const catLogRatios = extStats?.catLogRatios ?? new Map<string, number>();
  if (!extStats) {
    for (const [cat, vals] of catBuckets) {
      const s = [...vals].sort((a, b) => a - b);
      const med = median(s);
      catLogRatios.set(cat, (vals.length * med + 4 * globalLogRatio) / (vals.length + 4));
    }
  }

  const X: number[][] = [];
  const y: number[] = [];
  for (let i = 0; i < peers.length; i++) {
    const p = peers[i]!;
    const cat = p.category ?? 'Uncategorized';
    let catPrior = catLogRatios.get(cat) ?? globalLogRatio;
    if (looForTrain) {
      const bucket = catBuckets.get(cat) ?? [];
      if (bucket.length > 1) {
        const idxInBucket = bucket.indexOf(logRatios[i]!);
        const looVals = bucket.filter((_, idx) => idx !== idxInBucket).sort((a, b) => a - b);
        const looMed = median(looVals);
        catPrior = (looVals.length * looMed + 4 * globalLogRatio) / (looVals.length + 4);
      } else {
        catPrior = globalLogRatio;
      }
    }
    const rawAge = computeAgeDays(asOf, p.listed_at);
    const ageMissing = rawAge === null ? 1 : 0;
    const ageDays = rawAge ?? fallbackAgeDays;
    const g7d = clamp(p.change_7d ?? 0, -50, 100) / 100;
    X.push([
      1,
      Math.log(Math.max(1, p.tvl_usd)),
      catPrior,
      Math.log1p(p.chains.length),
      Math.log1p(ageDays) - meanLogAge,
      ageMissing,
      g7d,
    ]);
    y.push(Math.log(Math.max(1, p.mcap_usd!)));
  }

  return { X, y, fallbackAgeDays, meanLogAge, globalLogRatio, catLogRatios };
}

function fitHuberCore(
  X: number[][],
  y: number[],
  lambda: number
): { beta: number[]; se: number[]; sigmaMad: number; delta: number; weights: number[] } {
  const n = X.length;
  const d = X[0]!.length;
  let weights = new Array<number>(n).fill(1);
  let beta = fitWeightedRidge(X, y, weights, lambda);
  let sigmaMad = 0.5;
  let delta = 1.345 * sigmaMad;

  for (let it = 0; it < 20; it++) {
    const resids = y.map((yi, i) => {
      let pred = 0;
      const row = X[i]!;
      for (let j = 0; j < d; j++) pred += row[j]! * beta[j]!;
      return yi - pred;
    });
    const sortedR = [...resids].sort((a, b) => a - b);
    const medR = median(sortedR);
    const absDev = resids.map((r) => Math.abs(r - medR)).sort((a, b) => a - b);
    sigmaMad = Math.max(0.25, 1.4826 * median(absDev));
    delta = 1.345 * sigmaMad;
    weights = resids.map((r) => (Math.abs(r) <= delta ? 1 : delta / Math.abs(r)));
    const nextBeta = fitWeightedRidge(X, y, weights, lambda);
    let maxStep = 0;
    for (let j = 0; j < d; j++) maxStep = Math.max(maxStep, Math.abs(nextBeta[j]! - beta[j]!));
    beta = nextBeta;
    if (maxStep < 1e-8) break;
  }

  const XtWX: number[][] = Array.from({ length: d }, () => new Array<number>(d).fill(0));
  for (let i = 0; i < n; i++) {
    const row = X[i]!;
    const wi = weights[i]!;
    for (let j = 0; j < d; j++) {
      for (let k = 0; k < d; k++) {
        XtWX[j]![k]! += wi * row[j]! * row[k]!;
      }
    }
  }
  for (let j = 1; j < d; j++) XtWX[j]![j]! += lambda;
  const inv = invertMatrix(XtWX);
  const se = inv.map((row, j) => round4(sigmaMad * Math.sqrt(Math.max(0, row[j]!))));

  return { beta, se, sigmaMad, delta, weights };
}

function protocolFamilyKey(p: SnapshotProtocol): string {
  const first = p.name.trim().toLowerCase().split(/[\s\-_/:]+/)[0] ?? '';
  return first.length >= 3 ? first : p.slug.toLowerCase();
}

function buildGroupedFolds(protocols: SnapshotProtocol[], k = 5, seed = 2026): number[] {
  const groups = new Map<string, number[]>();
  for (let i = 0; i < protocols.length; i++) {
    const key = protocolFamilyKey(protocols[i]!);
    const arr = groups.get(key) ?? [];
    arr.push(i);
    groups.set(key, arr);
  }
  const groupList = seededShuffle([...groups.values()], seed);
  groupList.sort((a, b) => b.length - a.length);
  const foldTotals = new Array<number>(k).fill(0);
  const foldPos = new Array<number>(k).fill(0);
  const foldOf = new Array<number>(protocols.length).fill(0);
  for (const grp of groupList) {
    let bestFold = 0;
    let bestScore = Infinity;
    for (let f = 0; f < k; f++) {
      const score = foldTotals[f]! + 0.5 * foldPos[f]!;
      if (score < bestScore) {
        bestScore = score;
        bestFold = f;
      }
    }
    let posInGrp = 0;
    for (const idx of grp) {
      foldOf[idx] = bestFold;
      if (isLaunched(protocols[idx]!)) posInGrp++;
    }
    foldTotals[bestFold]! += grp.length;
    foldPos[bestFold]! += posInGrp;
  }
  return foldOf;
}

export function fitHuberScaleCurve(peers: Array<{ tvl: number; mcap: number }>): HuberScaleCurve {
  const n = peers.length;
  if (n < 2) {
    return { intercept: 6.5, slope: 0.55, interceptSe: 0, slopeSe: 0, sigmaMad: 1.5, delta: 2.0, nPeers: n, downweightedCount: 0, globalLogRatio: -1.5, catLogShifts: new Map() };
  }
  const xs = peers.map((p) => Math.log(Math.max(1, p.tvl)));
  const ys = peers.map((p) => Math.log(Math.max(1, p.mcap)));
  let w = new Array<number>(n).fill(1);
  let intercept = 6.5;
  let slope = 0.55;
  let sigmaMad = 1.5;
  let delta = 1.345 * sigmaMad;

  for (let it = 0; it < 25; it++) {
    let sw = 0, swx = 0, swy = 0;
    for (let i = 0; i < n; i++) {
      sw += w[i]!;
      swx += w[i]! * xs[i]!;
      swy += w[i]! * ys[i]!;
    }
    const mx = swx / Math.max(1e-12, sw);
    const my = swy / Math.max(1e-12, sw);
    let sxy = 0, sxx = 0;
    for (let i = 0; i < n; i++) {
      sxy += w[i]! * (xs[i]! - mx) * (ys[i]! - my);
      sxx += w[i]! * (xs[i]! - mx) ** 2;
    }
    const nextSlope = sxx > 1e-12 ? sxy / sxx : 0.55;
    const nextIntercept = my - nextSlope * mx;
    const step = Math.max(Math.abs(nextSlope - slope), Math.abs(nextIntercept - intercept));
    slope = nextSlope;
    intercept = nextIntercept;

    const resids = ys.map((y, i) => y - (intercept + slope * xs[i]!));
    const sortedR = [...resids].sort((a, b) => a - b);
    const medR = median(sortedR);
    const absDev = resids.map((r) => Math.abs(r - medR)).sort((a, b) => a - b);
    sigmaMad = Math.max(0.25, 1.4826 * median(absDev));
    delta = 1.345 * sigmaMad;
    w = resids.map((r) => (Math.abs(r) <= delta ? 1 : delta / Math.abs(r)));
    if (step < 1e-10 && it >= 2) break;
  }

  let a00 = 0, a01 = 0, a11 = 0;
  for (let i = 0; i < n; i++) {
    a00 += w[i]!;
    a01 += w[i]! * xs[i]!;
    a11 += w[i]! * xs[i]! * xs[i]!;
  }
  const det = Math.max(1e-12, a00 * a11 - a01 * a01);
  const interceptSe = round4(sigmaMad * Math.sqrt(Math.max(0, a11 / det)));
  const slopeSe = round4(sigmaMad * Math.sqrt(Math.max(0, a00 / det)));
  const downweightedCount = w.filter((wi) => wi < 0.999).length;

  return {
    intercept: round4(intercept),
    slope: round4(slope),
    interceptSe,
    slopeSe,
    sigmaMad: round4(sigmaMad),
    delta: round4(delta),
    nPeers: n,
    downweightedCount,
    globalLogRatio: -1.5,
    catLogShifts: new Map(),
  };
}

export function fitHuberCatScale(peers: SnapshotProtocol[]): HuberScaleCurve {
  const base = fitHuberScaleCurve(peers.map((p) => ({ tvl: p.tvl_usd, mcap: p.mcap_usd! })));
  if (peers.length === 0) return base;
  const ratios = peers.map((p) => Math.log(Math.max(1, p.mcap_usd!) / Math.max(1, p.tvl_usd))).sort((a, b) => a - b);
  const globalLogRatio = median(ratios);
  const byCat = new Map<string, number[]>();
  for (const p of peers) {
    const cat = p.category ?? 'Uncategorized';
    const arr = byCat.get(cat) ?? [];
    arr.push(Math.log(Math.max(1, p.mcap_usd!) / Math.max(1, p.tvl_usd)));
    byCat.set(cat, arr);
  }
  const catLogShifts = new Map<string, number>();
  for (const [cat, vals] of byCat) {
    const s = [...vals].sort((a, b) => a - b);
    const shrunk = (vals.length * median(s) + 6 * globalLogRatio) / (vals.length + 6);
    catLogShifts.set(cat, 0.5 * (shrunk - globalLogRatio));
  }
  return { ...base, globalLogRatio, catLogShifts };
}

export function predictHuberScale(
  p: SnapshotProtocol,
  asOf: string,
  fallbackAgeDays: number,
  curve: HuberScaleCurve
): { implied_value_usd: number; breakdown: ValuationBreakdown; clamped: boolean } {
  const tvl = Math.max(1, p.tvl_usd);
  const catShift = curve.catLogShifts.get(p.category ?? 'Uncategorized') ?? 0;
  const rawMultiple = Math.exp(curve.intercept + (curve.slope - 1) * Math.log(tvl) + catShift);
  const clamped = rawMultiple < 0.015 || rawMultiple > 20.0;
  const fittedMultiple = round3(clamp(rawMultiple, 0.015, 20.0));
  const clampedChange7d = round1(clamp(p.change_7d ?? 0, -50, 100));
  const rawAge = computeAgeDays(asOf, p.listed_at);
  const ageEstimated = rawAge === null;
  const ageDays = rawAge ?? fallbackAgeDays;

  const rawImplied = Math.round(tvl * fittedMultiple);
  const implied_value_usd = Math.max(1, Math.min(MAX_IMPLIED_USD, rawImplied));

  return {
    implied_value_usd,
    clamped,
    breakdown: {
      tvl_usd: tvl,
      category_multiple: fittedMultiple,
      clamped_change_7d: clampedChange7d,
      growth_factor: 1,
      age_days: ageDays,
      age_estimated: ageEstimated,
      maturity_factor: 1,
    },
  };
}

export function inspectHuberScaleWeights(
  peers: SnapshotProtocol[],
  curve: HuberScaleCurve
): Array<{ slug: string; category: string; weight: number; logResid: number }> {
  return peers
    .map((p) => {
      const catShift = curve.catLogShifts.get(p.category ?? 'Uncategorized') ?? 0;
      const resid = Math.log(Math.max(1, p.mcap_usd!)) - (curve.intercept + curve.slope * Math.log(Math.max(1, p.tvl_usd)) + catShift);
      const absR = Math.abs(resid);
      const weight = absR <= curve.delta ? 1 : curve.delta / absR;
      return {
        slug: p.slug,
        category: p.category ?? 'Uncategorized',
        weight: round3(weight),
        logResid: round3(resid),
      };
    })
    .sort((a, b) => a.weight - b.weight)
    .slice(0, 5);
}

function buildOddsFeatureStats(
  trainProtocols: SnapshotProtocol[],
  asOf: string,
  familyCounts: Map<string, number>
): OddsFeatureStats {
  let posTotal = 0;
  const catCounts = new Map<string, { pos: number; tot: number }>();
  const chainCounts = new Map<string, { pos: number; tot: number }>();
  const catTvls = new Map<string, number[]>();
  const ages: number[] = [];

  for (const p of trainProtocols) {
    const y = isLaunched(p) ? 1 : 0;
    posTotal += y;
    const cat = p.category ?? 'Uncategorized';
    const cc = catCounts.get(cat) ?? { pos: 0, tot: 0 };
    cc.pos += y;
    cc.tot += 1;
    catCounts.set(cat, cc);

    const seenChains = new Set<string>();
    for (const ch of p.chains) {
      if (seenChains.has(ch)) continue;
      seenChains.add(ch);
      const chc = chainCounts.get(ch) ?? { pos: 0, tot: 0 };
      chc.pos += y;
      chc.tot += 1;
      chainCounts.set(ch, chc);
    }

    const tvlArr = catTvls.get(cat) ?? [];
    tvlArr.push(Math.log(Math.max(1, p.tvl_usd)));
    catTvls.set(cat, tvlArr);

    const age = computeAgeDays(asOf, p.listed_at);
    if (age !== null) ages.push(age);
  }

  const globalRate = trainProtocols.length > 0 ? posTotal / trainProtocols.length : 0.5;
  ages.sort((a, b) => a - b);
  const medianAgeDays = ages.length > 0 ? Math.round(median(ages)) : 365;
  const logAges = trainProtocols.map((p) => Math.log1p(computeAgeDays(asOf, p.listed_at) ?? medianAgeDays));
  const meanLogAge = logAges.length > 0 ? logAges.reduce((a, b) => a + b, 0) / logAges.length : 0;

  const allLogTvls = trainProtocols.map((p) => Math.log(Math.max(1, p.tvl_usd)));
  const gMean = allLogTvls.length > 0 ? allLogTvls.reduce((a, b) => a + b, 0) / allLogTvls.length : 15;
  const gSd = allLogTvls.length > 1
    ? Math.sqrt(allLogTvls.reduce((s, v) => s + (v - gMean) ** 2, 0) / allLogTvls.length)
    : 2;

  const catTvlStats = new Map<string, { mean: number; sd: number }>();
  for (const [cat, vals] of catTvls) {
    const m = vals.reduce((a, b) => a + b, 0) / vals.length;
    const v = vals.reduce((s, x) => s + (x - m) ** 2, 0) / vals.length;
    catTvlStats.set(cat, {
      mean: (vals.length * m + 3 * gMean) / (vals.length + 3),
      sd: Math.max(0.5, Math.sqrt((vals.length * v + 3 * gSd * gSd) / (vals.length + 3))),
    });
  }

  return { globalRate, catCounts, chainCounts, catTvlStats, medianAgeDays, meanLogAge, familyCounts };
}

function smoothedLogit(pos: number, tot: number, globalRate: number, looLabel: 0 | 1 | null): number {
  const m = 6;
  const adjPos = looLabel === null ? pos : Math.max(0, pos - looLabel);
  const adjTot = looLabel === null ? tot : Math.max(0, tot - 1);
  const r = clamp((adjPos + m * globalRate) / (adjTot + m), 0.01, 0.99);
  return Math.log(r / (1 - r));
}

function buildOddsFeatureVector(
  p: SnapshotProtocol,
  asOf: string,
  stats: OddsFeatureStats,
  looLabel: 0 | 1 | null
): number[] {
  const cat = p.category ?? 'Uncategorized';
  const cc = stats.catCounts.get(cat) ?? { pos: 0, tot: 0 };
  const catLogit = smoothedLogit(cc.pos, cc.tot, stats.globalRate, looLabel);

  const primaryChain = p.chains[0];
  let primaryChainLogit = Math.log(clamp(stats.globalRate, 0.01, 0.99) / (1 - clamp(stats.globalRate, 0.01, 0.99)));
  if (primaryChain) {
    const pc = stats.chainCounts.get(primaryChain) ?? { pos: 0, tot: 0 };
    primaryChainLogit = smoothedLogit(pc.pos, pc.tot, stats.globalRate, looLabel);
  }

  let minChainLogit = primaryChainLogit;
  if (p.chains.length > 0) {
    minChainLogit = Infinity;
    for (const ch of p.chains) {
      const chc = stats.chainCounts.get(ch) ?? { pos: 0, tot: 0 };
      const lg = smoothedLogit(chc.pos, chc.tot, stats.globalRate, looLabel);
      if (lg < minChainLogit) minChainLogit = lg;
    }
  }

  const rawAge = computeAgeDays(asOf, p.listed_at);
  const ageMissing = rawAge === null ? 1 : 0;
  const logAgeC = Math.log1p(rawAge ?? stats.medianAgeDays) - stats.meanLogAge;
  const logAgeSq = Math.max(0, logAgeC);

  const logTvl = Math.log(Math.max(1, p.tvl_usd));
  const tvlStat = stats.catTvlStats.get(cat);
  const catTvlZ = tvlStat ? (logTvl - tvlStat.mean) / tvlStat.sd : 0;

  const logChains = Math.log1p(p.chains.length);
  const isSingleChain = p.chains.length <= 1 ? 1 : 0;
  const nonIssuingStruct = passesNonIssuingFilter(p) ? 0 : 1;
  const siblingLog = Math.log(Math.max(1, stats.familyCounts.get(protocolFamilyKey(p)) ?? 1));
  const g7d = clamp(p.change_7d ?? 0, -50, 100) / 100;
  const g7dMissing = p.change_7d === null ? 1 : 0;

  return [
    catLogit,
    minChainLogit,
    ageMissing,
    logAgeC,
    logAgeSq,
    catTvlZ,
    logChains,
    nonIssuingStruct,
    siblingLog,
    g7d,
  ];
}

function computeRecencyWeights(
  protocols: SnapshotProtocol[],
  asOf: string,
  decayDays = 365
): number[] {
  const ages = protocols.map((p) => computeAgeDays(asOf, p.listed_at));
  let minAge = Infinity;
  for (const a of ages) {
    if (a !== null && a < minAge) minAge = a;
  }
  if (!Number.isFinite(minAge)) minAge = 0;

  const raw = ages.map((a) => (a === null ? 0.25 : Math.exp(-Math.max(0, a - minAge) / decayDays)));
  const sum = raw.reduce((s, v) => s + v, 0);
  const scale = sum > 0 ? protocols.length / sum : 1;
  return raw.map((v) => v * scale);
}

function fitIrlsLogistic(
  XRaw: number[][],
  y: number[],
  lambda: number,
  sampleWeights?: number[]
): { weights: number[]; fisherSe: number[] } {
  const n = XRaw.length;
  const d = XRaw[0]!.length + 1;
  const X = XRaw.map((row) => [1, ...row]);
  const beta = new Array<number>(d).fill(0);

  const lossFn = (b: number[]): number => {
    let nll = 0;
    for (let i = 0; i < n; i++) {
      let z = 0;
      const row = X[i]!;
      for (let j = 0; j < d; j++) z += b[j]! * row[j]!;
      const p = clamp(sigmoid(z), 1e-12, 1 - 1e-12);
      const sw = sampleWeights ? sampleWeights[i]! : 1;
      nll -= sw * (y[i]! * Math.log(p) + (1 - y[i]!) * Math.log(1 - p));
    }
    let reg = 0;
    for (let j = 1; j < d; j++) reg += 0.5 * lambda * b[j]! * b[j]!;
    return nll + reg;
  };

  let curLoss = lossFn(beta);
  for (let it = 0; it < 20; it++) {
    const g = new Array<number>(d).fill(0);
    const H: number[][] = Array.from({ length: d }, () => new Array<number>(d).fill(0));
    for (let i = 0; i < n; i++) {
      const row = X[i]!;
      let z = 0;
      for (let j = 0; j < d; j++) z += beta[j]! * row[j]!;
      const p = sigmoid(z);
      const sw = sampleWeights ? sampleWeights[i]! : 1;
      const err = sw * (p - y[i]!);
      const wi = sw * (p * (1 - p) + 1e-6);
      for (let j = 0; j < d; j++) {
        g[j]! += err * row[j]!;
        const wXj = wi * row[j]!;
        for (let k = j; k < d; k++) H[j]![k]! += wXj * row[k]!;
      }
    }
    for (let j = 0; j < d; j++) {
      for (let k = 0; k < j; k++) H[j]![k] = H[k]![j]!;
      if (j > 0) {
        g[j]! += lambda * beta[j]!;
        H[j]![j]! += lambda;
      }
    }
    const step = solveLinearSystem(H, g);
    let alpha = 1;
    let accepted = false;
    while (alpha >= 0.05) {
      const cand = beta.map((v, j) => v - alpha * step[j]!);
      const candLoss = lossFn(cand);
      if (candLoss <= curLoss + 1e-9) {
        for (let j = 0; j < d; j++) beta[j] = cand[j]!;
        curLoss = candLoss;
        accepted = true;
        break;
      }
      alpha *= 0.5;
    }
    if (!accepted || Math.max(...step.map(Math.abs)) * alpha < 1e-7) break;
  }

  const HFinal: number[][] = Array.from({ length: d }, () => new Array<number>(d).fill(0));
  for (let i = 0; i < n; i++) {
    const row = X[i]!;
    let z = 0;
    for (let j = 0; j < d; j++) z += beta[j]! * row[j]!;
    const p = sigmoid(z);
    const sw = sampleWeights ? sampleWeights[i]! : 1;
    const wi = sw * (p * (1 - p) + 1e-6);
    for (let j = 0; j < d; j++) {
      for (let k = j; k < d; k++) HFinal[j]![k]! += wi * row[j]! * row[k]!;
    }
  }
  for (let j = 0; j < d; j++) {
    for (let k = 0; k < j; k++) HFinal[j]![k] = HFinal[k]![j]!;
    if (j > 0) HFinal[j]![j]! += lambda;
  }
  const inv = invertMatrix(HFinal);
  const fisherSe = inv.map((row, j) => round4(Math.sqrt(Math.max(0, row[j]!))));
  return { weights: beta, fisherSe };
}

export function fitOddsModelV2(
  protocols: SnapshotProtocol[],
  asOf: string,
  familyCounts: Map<string, number>,
  opts?: { fixedLambda?: number; skipPlatt?: boolean }
): OddsModelV2 {
  let lambda = opts?.fixedLambda ?? 2.5;
  let plattA = 1;
  let plattB = 0;
  const allWeights = computeRecencyWeights(protocols, asOf, 365);

  if ((opts?.fixedLambda === undefined || !opts?.skipPlatt) && protocols.length >= 40) {
    const folds = buildGroupedFolds(protocols, 5, 2026);
    const candidates = opts?.fixedLambda !== undefined ? [opts.fixedLambda] : [0.5, 1.5, 4.0, 10.0];
    let bestBrier = Infinity;
    let bestLogits: number[] = [];
    let bestY: number[] = [];
    let bestW: number[] = [];

    for (const candLam of candidates) {
      const oofLogits: number[] = [];
      const oofY: number[] = [];
      const oofW: number[] = [];
      for (let f = 0; f < 5; f++) {
        const train: SnapshotProtocol[] = [];
        const val: SnapshotProtocol[] = [];
        const valWeights: number[] = [];
        for (let i = 0; i < protocols.length; i++) {
          if (folds[i] === f) {
            val.push(protocols[i]!);
            valWeights.push(allWeights[i]!);
          } else {
            train.push(protocols[i]!);
          }
        }
        if (train.length < 10 || val.length === 0) continue;
        const st = buildOddsFeatureStats(train, asOf, familyCounts);
        const Xtr = train.map((p) => buildOddsFeatureVector(p, asOf, st, isLaunched(p) ? 1 : 0));
        const ytr = train.map((p) => (isLaunched(p) ? 1 : 0));
        const trainWeights = computeRecencyWeights(train, asOf, 365);
        const { means, sds } = columnStats(Xtr);
        const XtrS = Xtr.map((r) => scaleRow(r, means, sds));
        const { weights } = fitIrlsLogistic(XtrS, ytr, candLam, trainWeights);

        for (let i = 0; i < val.length; i++) {
          const p = val[i]!;
          const x = scaleRow(buildOddsFeatureVector(p, asOf, st, null), means, sds);
          let z = weights[0]!;
          for (let j = 0; j < x.length; j++) z += weights[j + 1]! * x[j]!;
          oofLogits.push(z);
          oofY.push(isLaunched(p) ? 1 : 0);
          oofW.push(valWeights[i]!);
        }
      }
      const brier = brierScore(oofY, oofLogits.map(sigmoid));
      if (brier < bestBrier) {
        bestBrier = brier;
        lambda = candLam;
        bestLogits = oofLogits;
        bestY = oofY;
        bestW = oofW;
      }
    }

    if (!opts?.skipPlatt && bestLogits.length >= 20) {
      const { weights: pw } = fitIrlsLogistic(bestLogits.map((z) => [z]), bestY, 0.05, bestW);
      if (pw[1]! > 0.05 && Number.isFinite(pw[0]!) && Number.isFinite(pw[1]!)) {
        plattB = round4(pw[0]!);
        plattA = round4(pw[1]!);
      }
    }
  }

  const stats = buildOddsFeatureStats(protocols, asOf, familyCounts);
  const X = protocols.map((p) => buildOddsFeatureVector(p, asOf, stats, isLaunched(p) ? 1 : 0));
  const y = protocols.map((p) => (isLaunched(p) ? 1 : 0));
  const { means, sds } = columnStats(X);
  const Xs = X.map((row) => scaleRow(row, means, sds));
  const { weights, fisherSe } = fitIrlsLogistic(Xs, y, lambda, allWeights);

  return { weights, fisherSe, means, sds, lambda, plattA, plattB, stats };
}

export function predictOddsV2(p: SnapshotProtocol, asOf: string, model: OddsModelV2): number {
  const feats = scaleRow(buildOddsFeatureVector(p, asOf, model.stats, null), model.means, model.sds);
  let z = model.weights[0]!;
  for (let j = 0; j < feats.length; j++) z += model.weights[j + 1]! * feats[j]!;
  return round3(clamp(sigmoid(model.plattA * z + model.plattB), 0.01, 0.99));
}

export function fitHuberValueModel(
  peers: SnapshotProtocol[],
  asOf: string,
  opts?: { fixedLambda?: number }
): HuberValueModel {
  let lambda = opts?.fixedLambda ?? 3.0;
  if (opts?.fixedLambda === undefined && peers.length >= 25) {
    const shuffled = seededShuffle(peers, 1337);
    const candidates = [1.0, 3.0, 8.0];
    let bestMedErr = Infinity;
    for (const candLam of candidates) {
      const absErrs: number[] = [];
      for (let fold = 0; fold < 5; fold++) {
        const train: SnapshotProtocol[] = [];
        const val: SnapshotProtocol[] = [];
        for (let i = 0; i < shuffled.length; i++) {
          if (i % 5 === fold) val.push(shuffled[i]!);
          else train.push(shuffled[i]!);
        }
        const tr = buildValueDesignMatrix(train, asOf, true);
        const core = fitHuberCore(tr.X, tr.y, candLam);
        const va = buildValueDesignMatrix(val, asOf, false, {
          fallbackAgeDays: tr.fallbackAgeDays,
          meanLogAge: tr.meanLogAge,
          globalLogRatio: tr.globalLogRatio,
          catLogRatios: tr.catLogRatios,
        });
        for (let i = 0; i < va.X.length; i++) {
          let pred = 0;
          for (let j = 0; j < core.beta.length; j++) pred += va.X[i]![j]! * core.beta[j]!;
          absErrs.push(Math.abs(pred - va.y[i]!));
        }
      }
      absErrs.sort((a, b) => a - b);
      const medErr = median(absErrs);
      if (medErr < bestMedErr) {
        bestMedErr = medErr;
        lambda = candLam;
      }
    }
  }

  const full = buildValueDesignMatrix(peers, asOf, true);
  const core = fitHuberCore(full.X, full.y, lambda);
  const downweightedCount = core.weights.filter((w) => w < 0.999).length;

  return {
    beta: core.beta,
    se: core.se,
    lambda,
    sigmaMad: round4(core.sigmaMad),
    delta: round4(core.delta),
    meanLogAge: full.meanLogAge,
    fallbackAgeDays: full.fallbackAgeDays,
    globalLogRatio: full.globalLogRatio,
    catLogRatios: full.catLogRatios,
    downweightedCount,
  };
}

export function predictHuberValue(
  p: SnapshotProtocol,
  asOf: string,
  model: HuberValueModel
): { implied_value_usd: number; breakdown: ValuationBreakdown; clamped: boolean } {
  const tvl = Math.max(1, p.tvl_usd);
  const cat = p.category ?? 'Uncategorized';
  const catPrior = model.catLogRatios.get(cat) ?? model.globalLogRatio;
  const clampedChange7d = round1(clamp(p.change_7d ?? 0, -50, 100));
  const g7d = clampedChange7d / 100;

  const rawAge = computeAgeDays(asOf, p.listed_at);
  const ageEstimated = rawAge === null;
  const ageDays = rawAge ?? model.fallbackAgeDays;

  const b = model.beta;
  const growthFactor = round3(Math.exp(b[6]! * g7d));
  const maturityFactor = round3(
    Math.exp(b[4]! * (Math.log1p(ageDays) - model.meanLogAge) + b[5]! * (ageEstimated ? 1 : 0))
  );
  const rawMultiple = Math.exp(
    b[0]! + (b[1]! - 1) * Math.log(tvl) + b[2]! * catPrior + b[3]! * Math.log1p(p.chains.length)
  );
  const clamped = rawMultiple < 0.015 || rawMultiple > 20.0;
  const fittedMultiple = round3(clamp(rawMultiple, 0.015, 20.0));

  const rawImplied = Math.round(tvl * fittedMultiple * growthFactor * maturityFactor);
  const implied_value_usd = Math.max(1, Math.min(MAX_IMPLIED_USD, rawImplied));

  return {
    implied_value_usd,
    clamped,
    breakdown: {
      tvl_usd: tvl,
      category_multiple: fittedMultiple,
      clamped_change_7d: clampedChange7d,
      growth_factor: growthFactor,
      age_days: ageDays,
      age_estimated: ageEstimated,
      maturity_factor: maturityFactor,
    },
  };
}

export function inspectHuberWeights(
  peers: SnapshotProtocol[],
  asOf: string,
  model: HuberValueModel
): Array<{ slug: string; category: string; weight: number; logResid: number }> {
  const full = buildValueDesignMatrix(peers, asOf, false, {
    fallbackAgeDays: model.fallbackAgeDays,
    meanLogAge: model.meanLogAge,
    globalLogRatio: model.globalLogRatio,
    catLogRatios: model.catLogRatios,
  });
  return peers
    .map((p, i) => {
      let pred = 0;
      for (let j = 0; j < model.beta.length; j++) pred += full.X[i]![j]! * model.beta[j]!;
      const resid = full.y[i]! - pred;
      const absR = Math.abs(resid);
      const weight = absR <= model.delta ? 1 : model.delta / absR;
      return {
        slug: p.slug,
        category: p.category ?? 'Uncategorized',
        weight: round3(weight),
        logResid: round3(resid),
      };
    })
    .sort((a, b) => a.weight - b.weight)
    .slice(0, 5);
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

export function runDualValidation(
  protocols: SnapshotProtocol[],
  asOf: string,
  familyCounts: Map<string, number>
): ValidationMetrics {
  // 1) 5-Fold Mother-Protocol Grouped Cross-Validation
  const folds = buildGroupedFolds(protocols, 5, 2026);
  const cvOddsPred: number[] = [];
  const cvOddsTrue: number[] = [];
  const cvValPred: number[] = [];
  const cvValTrue: number[] = [];
  let nTrain = 0;
  let nTest = 0;

  for (let f = 0; f < 5; f++) {
    const train: SnapshotProtocol[] = [];
    const test: SnapshotProtocol[] = [];
    for (let i = 0; i < protocols.length; i++) {
      if (folds[i] === f) test.push(protocols[i]!);
      else train.push(protocols[i]!);
    }
    nTrain = train.length;
    nTest = test.length;
    const om = fitOddsModelV2(train, asOf, familyCounts);
    for (const p of test) {
      cvOddsPred.push(predictOddsV2(p, asOf, om));
      cvOddsTrue.push(isLaunched(p) ? 1 : 0);
    }

    const trainPeers = train.filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0);
    const testPeers = test.filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0);
    if (trainPeers.length >= 10 && testPeers.length >= 1) {
      const curve = fitHuberCatScale(trainPeers);
      for (const p of testPeers) {
        const catShift = curve.catLogShifts.get(p.category ?? 'Uncategorized') ?? 0;
        cvValPred.push(curve.intercept + curve.slope * Math.log(Math.max(1, p.tvl_usd)) + catShift);
        cvValTrue.push(Math.log(Math.max(1, p.mcap_usd!)));
      }
    }
  }

  const cvAbsErrs = cvValTrue.map((a, i) => Math.abs(cvValPred[i]! - a)).sort((a, b) => a - b);
  const cvValueFactor = cvAbsErrs.length > 0 ? round3(Math.exp(median(cvAbsErrs))) : 1;
  const cvMape = cvValTrue.length > 0
    ? round4(cvValTrue.reduce((s, a, i) => s + Math.abs(Math.exp(cvValPred[i]!) - Math.exp(a)) / Math.exp(a), 0) / cvValTrue.length)
    : 0;

  // 2) Temporal Walk-Forward Validation (70/30 & 80/20 on listed_at)
  const undated = protocols.filter((p) => !p.listed_at);
  const dated = protocols
    .filter((p) => Boolean(p.listed_at))
    .sort((a, b) => (a.listed_at! < b.listed_at! ? -1 : a.listed_at! > b.listed_at! ? 1 : 0));

  let wfAucSum = 0;
  let wfBrierSum = 0;
  let wf70OddsAuc = 0.5;
  let wf70OddsBrier = 0.25;
  let wf80OddsAuc = 0.5;
  let wf80OddsBrier = 0.25;
  const wfFracs = [0.7, 0.8];
  let wfOddsCount = 0;

  for (const frac of wfFracs) {
    const cut = Math.floor(dated.length * frac);
    if (cut < 10 || cut >= dated.length) continue;
    const wfTrain = [...undated, ...dated.slice(0, cut)];
    const wfTest = dated.slice(cut);
    const om = fitOddsModelV2(wfTrain, asOf, familyCounts);
    const wfPredO = wfTest.map((p) => predictOddsV2(p, asOf, om));
    const wfTrueO = wfTest.map((p) => (isLaunched(p) ? 1 : 0));
    const a = aucScore(wfTrueO, wfPredO);
    const b = brierScore(wfTrueO, wfPredO);
    if (frac === 0.7) {
      wf70OddsAuc = round4(a);
      wf70OddsBrier = round4(b);
    } else {
      wf80OddsAuc = round4(a);
      wf80OddsBrier = round4(b);
    }
    wfAucSum += a;
    wfBrierSum += b;
    wfOddsCount++;
  }

  // Value model Walk-Forward: split on live-token peers with mcap > 0 & tvl > 0
  // so recent launched tokens form a true out-of-time valuation test set.
  const allMcap = protocols.filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0);
  const mcapUndated = allMcap.filter((p) => !p.listed_at);
  const mcapDated = allMcap
    .filter((p) => Boolean(p.listed_at))
    .sort((a, b) => (a.listed_at! < b.listed_at! ? -1 : a.listed_at! > b.listed_at! ? 1 : 0));

  let wfCorrSum = 0;
  let wfFactorSum = 0;
  let wfBaseSum = 0;
  let wfValCount = 0;
  for (const frac of wfFracs) {
    const cut = Math.floor(mcapDated.length * frac);
    if (cut < 10 || cut >= mcapDated.length) continue;
    const wfTrainPeers = [...mcapUndated, ...mcapDated.slice(0, cut)];
    const wfTestPeers = mcapDated.slice(cut);
    const curve = fitHuberCatScale(wfTrainPeers);
    const pred = wfTestPeers.map((p) => {
      const catShift = curve.catLogShifts.get(p.category ?? 'Uncategorized') ?? 0;
      return curve.intercept + curve.slope * Math.log(Math.max(1, p.tvl_usd)) + catShift;
    });
    const actual = wfTestPeers.map((p) => Math.log(Math.max(1, p.mcap_usd!)));
    wfCorrSum += pearson(pred, actual);
    const absE = actual.map((a, i) => Math.abs(pred[i]! - a)).sort((a, b) => a - b);
    wfFactorSum += Math.exp(median(absE));
    const constMed = median(wfTrainPeers.map((p) => Math.log(Math.max(1, p.mcap_usd!))).sort((a, b) => a - b));
    const baseE = actual.map((a) => Math.abs(constMed - a)).sort((a, b) => a - b);
    wfBaseSum += Math.exp(median(baseE));
    wfValCount++;
  }

  return {
    oddsAuc: round4(aucScore(cvOddsTrue, cvOddsPred)),
    oddsBrier: round4(brierScore(cvOddsTrue, cvOddsPred)),
    valueCorr: round4(pearson(cvValPred, cvValTrue)),
    valueFactor: cvValueFactor,
    valueMape: cvMape,
    wfOddsAuc: wfOddsCount > 0 ? round4(wfAucSum / wfOddsCount) : 0.5,
    wfOddsBrier: wfOddsCount > 0 ? round4(wfBrierSum / wfOddsCount) : 0.25,
    wf70OddsAuc,
    wf70OddsBrier,
    wf80OddsAuc,
    wf80OddsBrier,
    wfValueCorr: wfValCount > 0 ? round4(wfCorrSum / wfValCount) : 0,
    wfValueFactor: wfValCount > 0 ? round3(wfFactorSum / wfValCount) : cvValueFactor,
    wfBaselineFactor: wfValCount > 0 ? round3(wfBaseSum / wfValCount) : cvValueFactor,
    nTrain,
    nTest,
  };
}

export function heldOutValidation(protocols: SnapshotProtocol[], asOf: string): ValidationMetrics {
  const familyCounts = new Map<string, number>();
  for (const p of protocols) {
    const k = protocolFamilyKey(p);
    familyCounts.set(k, (familyCounts.get(k) ?? 0) + 1);
  }
  return runDualValidation(protocols, asOf, familyCounts);
}

export function heldOutValidationLegacyRemoved(protocols: SnapshotProtocol[], asOf: string): ValidationMetrics {
  const seeds = [7, 42];
  let aucSum = 0;
  let brierSum = 0;
  let corrSum = 0;
  let factorSum = 0;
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

    const isValPeer = (p: SnapshotProtocol): boolean =>
      (p.gecko_id !== null || p.symbol !== null) &&
      p.mcap_usd !== null &&
      p.mcap_usd > 0 &&
      p.tvl_usd > 0 &&
      !VALUATION_EXCLUDED_CATEGORIES.has(p.category ?? 'Uncategorized');

    const trainPeers = train.filter(isValPeer);
    const testPeers = test.filter(isValPeer);
    if (trainPeers.length >= 10 && testPeers.length >= 2) {
      const valModel = fitHuberValueModel(trainPeers, asOf);
      const testDesign = buildValueDesignMatrix(testPeers, asOf, false, {
        fallbackAgeDays: valModel.fallbackAgeDays,
        meanLogAge: valModel.meanLogAge,
        globalLogRatio: valModel.globalLogRatio,
        catLogRatios: valModel.catLogRatios,
      });
      const pred = testDesign.X.map((row) =>
        row.reduce((s, v, j) => s + v * valModel.beta[j]!, 0)
      );
      const actual = testDesign.y;
      corrSum += pearson(pred, actual);
      const absLogErrs = actual.map((a, i) => Math.abs(pred[i]! - a)).sort((a, b) => a - b);
      factorSum += Math.exp(median(absLogErrs));
      mapeSum +=
        actual.reduce((s, a, i) => s + Math.abs(Math.exp(pred[i]!) - Math.exp(a)) / Math.exp(a), 0) /
        Math.max(1, actual.length);
    } else {
      factorSum += 1;
    }
  }
  const k = seeds.length;
  return {
    oddsAuc: round4(aucSum / k),
    oddsBrier: round4(brierSum / k),
    valueCorr: round4(corrSum / k),
    valueFactor: round3(factorSum / k),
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
// 10% of implied token value allocated to community/points airdrop for the
// TGE campaign (with a 5%-20% sensitivity range displayed in the detail view).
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
  const walletExpectedUsd =
    Math.round(expectedProtocolValueUsd * AIRDROP_POOL_SHARE * (capitalUsd / safeTvl) * 100) / 100;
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
  candidates: SnapshotProtocol[],
  allProtocols: SnapshotProtocol[],
  asOf: string,
  fallbackAgeDays: number,
  familyCounts: Map<string, number>,
  fixedOddsLambda: number
): Map<string, { lo: number; hi: number }> {
  // Synchronized bootstrap: resample all snapshot protocols, refit both the
  // 1D Huber scale curve and the 14-feature IRLS launch-odds model, re-value
  // and re-rank all candidates.
  const rnd = mulberry32(BOOTSTRAP_SEED);
  const ranksBySlug = new Map<string, number[]>();
  for (const p of candidates) ranksBySlug.set(p.slug, []);
  const n = allProtocols.length;
  for (let b = 0; b < BOOTSTRAP_REPLICATES; b++) {
    const resampled: SnapshotProtocol[] = [];
    for (let i = 0; i < n; i++) resampled.push(allProtocols[Math.floor(rnd() * n)]!);
    const resampledPeers = resampled.filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0);
    const bootCurve = fitHuberCatScale(resampledPeers);
    const bootOdds = fitOddsModelV2(resampled, asOf, familyCounts, {
      fixedLambda: fixedOddsLambda,
      skipPlatt: true,
    });
    const valued = candidates.map((p) => {
      const { implied_value_usd: base } = predictHuberScale(p, asOf, fallbackAgeDays, bootCurve);
      const odds = predictOddsV2(p, asOf, bootOdds);
      return { slug: p.slug, tvl_usd: p.tvl_usd, iv: Math.max(1, Math.round(base * odds)) };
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
  diagnostics: ModelDiagnostics;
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

  const familyCounts = new Map<string, number>();
  for (const p of snapshot.protocols) {
    const k = protocolFamilyKey(p);
    familyCounts.set(k, (familyCounts.get(k) ?? 0) + 1);
  }

  // MVP-1 v2: 1D Huber scale curve fitted on all live-token peers with mcap > 0 & tvl > 0.
  const valuePeerProtocols = snapshot.protocols.filter(
    (p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0
  );
  const scaleCurve = fitHuberCatScale(valuePeerProtocols);
  const sizeCurve: SizeCurve = {
    intercept: scaleCurve.intercept,
    slope: scaleCurve.slope,
    residualSd: scaleCurve.sigmaMad,
  };

  // MVP-2: 14-feature LOO IRLS logistic launch-odds model + Platt calibration.
  const oddsModel = fitOddsModelV2(snapshot.protocols, snapshot.as_of, familyCounts);
  // Dual holdout validation: 5-fold mother-protocol grouped CV + Temporal Walk-Forward.
  const validation = runDualValidation(snapshot.protocols, snapshot.as_of, familyCounts);

  let clampedCount = 0;

  const scored = candidates.map((p) => {
    const cat = p.category ?? 'Uncategorized';
    const { implied_value_usd: baseImplied, breakdown, clamped } = predictHuberScale(
      p,
      snapshot.as_of,
      fallbackAgeDays,
      scaleCurve
    );
    if (clamped) clampedCount++;
    const launchOdds = predictOddsV2(p, snapshot.as_of, oddsModel);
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
      farm_net_per_hour_usd: round2(econ.netPerHourUsd),
      farm_hurdle_per_hour_usd: round2(econ.hurdlePerHourUsd),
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

  const finalBoard = scored;

  // Synchronized 200-replicate bootstrap rank ranges.
  const rankRanges = bootstrapRankRanges(
    candidates,
    snapshot.protocols,
    snapshot.as_of,
    fallbackAgeDays,
    familyCounts,
    oddsModel.lambda
  );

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
        !VALUATION_EXCLUDED_CATEGORIES.has(p.category ?? 'Uncategorized')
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
      ratio: round3(p.mcap_usd! / p.tvl_usd),
    }));

  const benchmarksObj: RadarPayload['benchmarks'] = {};
  for (const row of finalBoard) {
    if (!benchmarksObj[row.category]) {
      const b = byCategory.get(row.category)!;
      benchmarksObj[row.category] = {
        n: b.peer_count,
        med: round3(b.median_mcap_tvl),
        mult: round3(b.launch_multiple),
        peers: b.peers.map((x) => ({ s: x.slug, n: x.name, r: round3(x.ratio) })),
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
    g: r.change_7d === null ? null : round1(r.change_7d),
    w: r.on_watchlist ? 1 : 0,
    iv: r.implied_value_usd,
    o: round3(r.launch_odds),
    m: round3(r.breakdown.category_multiple),
    cg: round1(r.breakdown.clamped_change_7d),
    gf: round3(r.breakdown.growth_factor),
    ad: r.breakdown.age_days,
    ae: r.breakdown.age_estimated ? 1 : 0,
    mf: round3(r.breakdown.maturity_factor),
    rl: r.rank_lo,
    rh: r.rank_hi,
    nh: round2(r.farm_net_per_hour_usd),
    hr: round2(r.farm_hurdle_per_hour_usd),
  }));

  const value_model: ValueModelSummary = {
    beta: [scaleCurve.intercept, scaleCurve.slope],
    se: [scaleCurve.interceptSe, scaleCurve.slopeSe],
    lam: 0,
    mad: round3(scaleCurve.sigmaMad),
    clamped: clampedCount,
  };

  const odds_model = {
    lam: oddsModel.lambda,
    pa: round3(oddsModel.plattA),
    pb: round3(oddsModel.plattB),
    max_se: round3(Math.max(...oddsModel.fisherSe)),
  };

  const payload: RadarPayload = {
    as_of: snapshot.as_of,
    floor_usd: snapshot.floor_usd,
    total_protocols: snapshot.protocols.length,
    watchlist_count: finalBoard.filter((r) => r.on_watchlist).length,
    discovery_count: finalBoard.filter((r) => !r.on_watchlist).length,
    global_median_mcap_tvl: globalMedian,
    size_curve: sizeCurve,
    value_model,
    odds_model,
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

  const top15DistinctMult = new Set(finalBoard.slice(0, 15).map((r) => r.breakdown.category_multiple)).size;
  const top10NonDegenerateRanks = finalBoard.slice(0, 10).filter((r) => r.rank_lo < r.rank_hi).length;
  const aboveCount = finalBoard.filter((r) => r.farm_verdict === 'above-risk-free').length;
  const belowCount = finalBoard.length - aboveCount;
  const diagnostics: ModelDiagnostics = {
    cvOddsAuc: validation.oddsAuc,
    cvOddsBrier: validation.oddsBrier,
    wfOddsAuc: validation.wfOddsAuc,
    wfOddsBrier: validation.wfOddsBrier,
    wf70OddsAuc: validation.wf70OddsAuc,
    wf70OddsBrier: validation.wf70OddsBrier,
    wf80OddsAuc: validation.wf80OddsAuc,
    wf80OddsBrier: validation.wf80OddsBrier,
    cvValueCorr: validation.valueCorr,
    cvValueFactor: validation.valueFactor,
    wfValueCorr: validation.wfValueCorr,
    wfValueFactor: validation.wfValueFactor,
    wfBaselineFactor: validation.wfBaselineFactor,
    top15DistinctMult,
    top10NonDegenerateRanks,
    aboveCount,
    belowCount,
    clampedCount,
    downweightedTop5: inspectHuberScaleWeights(valuePeerProtocols, scaleCurve),
  };

  return { board: finalBoard, payload, diagnostics };
}
