(function (global) {
  function computeImpliedValue(tvlUsd, categoryMultiple, change7dPct, ageDays) {
    var clampedPct = Math.max(-50, Math.min(100, change7dPct === null || change7dPct === undefined ? 0 : change7dPct));
    var growthFactor = 1 + 0.40 * (clampedPct / 100);
    var maturityFactor = 0.85 + 0.45 * Math.min(1, Math.log1p(ageDays) / Math.log1p(730));
    var implied = Math.max(1, Math.round(tvlUsd * categoryMultiple * growthFactor * maturityFactor));
    return {
      implied: implied,
      clampedPct: clampedPct,
      growthFactor: Math.round(growthFactor * 1e4) / 1e4,
      maturityFactor: Math.round(maturityFactor * 1e4) / 1e4
    };
  }

  function gasProfileFor(chains) {
    var list = chains || [];
    var primary = list[0] || 'Ethereum';
    var ultra = list.find(function (c) { return /^(Solana|Sui|Aptos|Starknet|Sei|Near|TON)$/i.test(c); });
    if (ultra) return { chain: ultra, gasUsd: 0.05, cadence: 'weekly' };
    var low = list.find(function (c) { return /^(Arbitrum|Base|Optimism|Polygon|Avalanche|BSC|Gnosis|Scroll|Linea|zkSync|Blast|Mantle|Hyperliquid)$/i.test(c); });
    if (low) return { chain: low, gasUsd: 0.45, cadence: 'weekly' };
    if (/Ethereum/i.test(primary)) return { chain: 'Ethereum', gasUsd: 18, cadence: 'bi-weekly' };
    if (/Bitcoin/i.test(primary)) return { chain: 'Bitcoin', gasUsd: 5, cadence: 'bi-weekly' };
    return { chain: primary, gasUsd: 2.5, cadence: 'weekly' };
  }

  function capitalTierFor(tvlUsd, gasUsd) {
    if (gasUsd >= 10) return tvlUsd >= 200000000 ? 5000 : 3000;
    if (tvlUsd >= 200000000) return 2500;
    if (tvlUsd >= 50000000) return 1500;
    return 750;
  }

  function buildFarmPlan(row) {
    var cat = row.c || 'DeFi';
    var gas = gasProfileFor(row.ch);
    var capital = capitalTierFor(row.t, gas.gasUsd);
    var holdDays = row.ad > 365 ? 30 : row.cg > 10 ? 45 : 60;
    var txCount = gas.cadence === 'weekly' ? Math.max(4, Math.round(holdDays / 7) + 2) : Math.max(3, Math.round(holdDays / 14) + 2);
    var estGasTotal = Math.max(2, Math.round(txCount * gas.gasUsd));
    var altChain = (row.ch || []).find(function (c) { return c !== gas.chain; });
    var chainList = altChain ? (gas.chain + ' (or ' + altChain + ')') : gas.chain;

    var core = 'Deposit $' + capital.toLocaleString('en-US') + ' into ' + row.n + "'s primary " + cat + ' pool on ' + chainList + ' to start accruing protocol points.';
    var secondary = 'Execute ' + txCount + ' organic ' + cat.toLowerCase() + ' interactions across ' + holdDays + ' days (15 mins/week) to avoid single-tx sybil filters.';

    if (/Risk Curators|Onchain Capital Allocator/i.test(cat)) {
      core = 'Allocate $' + capital.toLocaleString('en-US') + ' USDC/ETH into ' + row.n + "'s flagship curated vault on " + chainList + ' (est. $' + gas.gasUsd.toFixed(2) + ' entry gas, 10 mins).';
      secondary = 'Hold vault shares for ' + holdDays + ' days and rebalance once every 14 days (~$' + (gas.gasUsd * 2).toFixed(2) + ' gas) to capture curator epoch multipliers.';
    } else if (/Lending|CDP|Collateral/i.test(cat)) {
      core = 'Supply $' + capital.toLocaleString('en-US') + ' collateral on ' + row.n + ' (' + chainList + ') and borrow 35% LTV in stablecoins (est. $' + (gas.gasUsd * 2).toFixed(2) + ' gas, 15 mins).';
      secondary = 'Loop or hold active debt position for ' + holdDays + ' days; repay/adjust LTV bi-weekly (10 mins/check) to log sustained borrower activity.';
    } else if (/Dexs|Liquidity Manager/i.test(cat)) {
      core = 'Provide $' + capital.toLocaleString('en-US') + ' concentrated liquidity in ' + row.n + "'s top fee-tier pool on " + chainList + ' (est. $' + gas.gasUsd.toFixed(2) + ' gas, 12 mins).';
      secondary = 'Route $' + Math.round(capital * 1.5).toLocaleString('en-US') + ' cumulative spot swaps over ' + Math.max(4, Math.round(holdDays / 10)) + ' weeks (~$' + estGasTotal + ' total gas/slippage).';
    } else if (/Derivatives|Basis Trading|Options/i.test(cat)) {
      core = 'Deposit $' + capital.toLocaleString('en-US') + ' margin on ' + row.n + ' (' + chainList + ') and open a delta-neutral or hedged perp position (est. $' + gas.gasUsd.toFixed(2) + ' gas, 15 mins).';
      secondary = 'Maintain open interest and generate $' + (capital * 4).toLocaleString('en-US') + ' notional volume across ' + holdDays + ' days (~15 mins/week).';
    } else if (/RWA|Yield|Farm/i.test(cat)) {
      core = 'Mint or stake $' + capital.toLocaleString('en-US') + ' into ' + row.n + "'s yield-bearing vault on " + chainList + ' (est. $' + gas.gasUsd.toFixed(2) + ' gas, 10 mins).';
      secondary = 'Claim and compound accrued yield every 14 days over a ' + holdDays + '-day window (~$' + estGasTotal + ' cumulative gas, 10 mins/cycle).';
    }

    var momentum = row.cg >= 5
      ? ('TVL grew ' + row.cg.toFixed(1) + '% over 7d; size in early before epoch dilution, capping total gas/fee budget at $' + estGasTotal + '.')
      : ('7d TVL change is ' + row.cg.toFixed(1) + '%; set a weekly 5-min alert to exit if protocol TVL drops >25% or smart-contract risk spikes.');

    // Farm economics (same arithmetic as lib/model.ts farmEconomics):
    // a retail wallet's expected airdrop = protocol expected value x 10%
    // pool share x (capital / TVL) x season share (holdDays / 180d);
    // the risk-free hurdle is the same capital parked at 4.0% p.a.
    // (T-bill assumption) over the whole lockup, per active hour.
    // row.nh / row.hr carry the same numbers.
    var hours = Math.round((holdDays / 7) * 12 + 25) / 60;
    var safeTvl = Math.max(capital, row.t || 1);
    var seasonShare = Math.min(1, holdDays / 180);
    var walletExpected = Math.round(row.iv * 0.10 * (capital / safeTvl) * seasonShare * 100) / 100;
    var oppCost = Math.round(capital * 0.04 * (holdDays / 365) * 100) / 100;
    var netPerHour = Math.round(((walletExpected - estGasTotal) / hours) * 100) / 100;
    var hurdlePerHour = Math.round((oppCost / hours) * 100) / 100;

    return {
      estCostUsd: estGasTotal,
      estHoldDays: holdDays,
      capitalUsd: capital,
      chain: gas.chain,
      estHours: hours,
      walletExpectedUsd: walletExpected,
      opportunityCostUsd: oppCost,
      netPerHourUsd: netPerHour,
      hurdlePerHourUsd: hurdlePerHour,
      aboveRiskFree: netPerHour > hurdlePerHour,
      steps: [
        'Wallet & Network Prep: Bridge $' + capital.toLocaleString('en-US') + ' + $' + Math.max(15, estGasTotal * 2) + ' gas buffer to ' + gas.chain + ' (est. 10 mins, ~$' + Math.min(8, Math.max(1, Math.round(gas.gasUsd))) + ' bridge fee).',
        core,
        secondary,
        'Risk & Momentum Guard: ' + momentum,
        'Snapshot & Claim Readiness: Maintain position >=' + holdDays + ' days (total time ~' + Math.round((holdDays / 7) * 12 + 25) + ' mins, est. total fees ~$' + estGasTotal + '); verify wallet eligibility before TGE.'
      ]
    };
  }

  global.RadarModel = {
    computeImpliedValue: computeImpliedValue,
    buildFarmPlan: buildFarmPlan
  };
})(window);
