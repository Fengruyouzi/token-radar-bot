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
  implied_value_usd: number;
  farm_steps: string[];
  category: string;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  on_watchlist: boolean;
  tier: 'watchlist' | 'discovery';
  est_cost_usd: number;
  est_hold_days: number;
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
  l: string | null; // listed_at
  w: 0 | 1;    // on_watchlist
  iv: number;  // implied_value_usd
  m: number;   // category_multiple
  cg: number;  // clamped_change_7d
  gf: number;  // growth_factor
  ad: number;  // age_days
  ae: 0 | 1;   // age_estimated
  mf: number;  // maturity_factor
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

export interface RadarPayload {
  as_of: string;
  floor_usd: number;
  total_protocols: number;
  watchlist_count: number;
  discovery_count: number;
  global_median_mcap_tvl: number;
  fdv_expansion: number;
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
): { steps: string[]; estCostUsd: number; estHoldDays: number } {
  const cat = p.category ?? 'DeFi';
  const gas = gasProfileFor(p.chains);
  const capital = capitalTierFor(p.tvl_usd, gas.gasUsd);
  const holdDays = breakdown.age_days > 365 ? 30 : breakdown.clamped_change_7d > 10 ? 45 : 60;
  const txCount = gas.cadence === 'weekly' ? Math.max(4, Math.round(holdDays / 7) + 2) : Math.max(3, Math.round(holdDays / 14) + 2);
  const estGasTotal = Math.max(2, Math.round(txCount * gas.gasUsd));
  const chainList = p.chains.length > 1 ? `${gas.chain} (or ${p.chains[1]})` : gas.chain;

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
    `Snapshot & Claim Readiness: Maintain position >=${holdDays} days (total time ~${Math.round((holdDays / 7) * 12 + 25)} mins, est. total fees ~$${estGasTotal}); verify wallet eligibility before TGE.`,
  ];

  return { steps, estCostUsd: estGasTotal, estHoldDays: holdDays };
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

  const scored = candidates.map((p) => {
    const cat = p.category ?? 'Uncategorized';
    const bench = byCategory.get(cat) ?? {
      category: cat,
      peer_count: 0,
      median_mcap_tvl: globalMedian,
      launch_multiple: round4(clamp(globalMedian * FDV_EXPANSION, 0.25, 1.60)),
      peers: [],
    };
    const { implied_value_usd, breakdown } = computeImpliedValue(p, bench.launch_multiple, snapshot.as_of, fallbackAgeDays);
    const { steps, estCostUsd, estHoldDays } = buildFarmSteps(p, breakdown);
    const onWatchlist = watchlistSet.has(p.slug);

    return {
      slug: p.slug,
      name: p.name,
      rank: 0,
      implied_value_usd,
      farm_steps: steps,
      category: cat,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      change_7d: p.change_7d,
      listed_at: p.listed_at,
      on_watchlist: onWatchlist,
      tier: onWatchlist ? ('watchlist' as const) : ('discovery' as const),
      est_cost_usd: estCostUsd,
      est_hold_days: estHoldDays,
      breakdown,
    };
  });

  scored.sort((a, b) => {
    if (b.implied_value_usd !== a.implied_value_usd) return b.implied_value_usd - a.implied_value_usd;
    if (b.tvl_usd !== a.tvl_usd) return b.tvl_usd - a.tvl_usd;
    return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
  });

  // Keep all watchlist protocols + top 80 discovery protocols (120 rows total) so dashboard/ stays < 65KB
  let discKept = 0;
  const finalBoard = scored.filter((r) => {
    if (r.on_watchlist) return true;
    if (discKept < 80) {
      discKept++;
      return true;
    }
    return false;
  });

  finalBoard.forEach((row, idx) => {
    row.rank = idx + 1;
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
    ch: r.chains.slice(0, 5),
    t: r.tvl_usd,
    g: r.change_7d,
    l: r.listed_at,
    w: r.on_watchlist ? 1 : 0,
    iv: r.implied_value_usd,
    m: r.breakdown.category_multiple,
    cg: r.breakdown.clamped_change_7d,
    gf: r.breakdown.growth_factor,
    ad: r.breakdown.age_days,
    ae: r.breakdown.age_estimated ? 1 : 0,
    mf: r.breakdown.maturity_factor,
  }));

  const payload: RadarPayload = {
    as_of: snapshot.as_of,
    floor_usd: snapshot.floor_usd,
    total_protocols: snapshot.protocols.length,
    watchlist_count: finalBoard.filter((r) => r.on_watchlist).length,
    discovery_count: finalBoard.filter((r) => !r.on_watchlist).length,
    global_median_mcap_tvl: globalMedian,
    fdv_expansion: FDV_EXPANSION,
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
