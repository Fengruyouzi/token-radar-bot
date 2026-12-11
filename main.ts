import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildRadarModel, type Snapshot } from './lib/model.ts';
import { buildDossier } from './vendor/makefun-board.ts';

function readArg(flag: string, fallback: string): string {
  const idx = process.argv.indexOf(flag);
  if (idx !== -1 && idx + 1 < process.argv.length) {
    return process.argv[idx + 1]!;
  }
  return fallback;
}

function copyTree(srcDir: string, dstDir: string): string[] {
  mkdirSync(dstDir, { recursive: true, mode: 0o755 });
  const copied: string[] = [];
  const entries = readdirSync(srcDir, { withFileTypes: true }).sort((a, b) =>
    a.name < b.name ? -1 : a.name > b.name ? 1 : 0
  );
  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;
    const srcPath = join(srcDir, entry.name);
    const dstPath = join(dstDir, entry.name);
    if (entry.isDirectory()) {
      copied.push(...copyTree(srcPath, dstPath));
    } else if (entry.isFile()) {
      const bytes = readFileSync(srcPath);
      writeFileSync(dstPath, bytes, { mode: 0o644 });
      copied.push(dstPath);
    }
  }
  return copied;
}

const botDir = dirname(fileURLToPath(import.meta.url));
const inputPath = readArg(
  '--input',
  join(process.env.MAKEFUN_INPUT_DIR || '/input', 'snapshot.json')
);
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';

const snapshot = JSON.parse(readFileSync(inputPath, 'utf8')) as Snapshot;
const { board, payload, diagnostics } = buildRadarModel(snapshot);

mkdirSync(outDir, { recursive: true });

const boardJson = JSON.stringify(
  {
    as_of: snapshot.as_of,
    formula: 'expected_value_usd = tvl_usd * huber_cat_multiple(TVL, Cat) * P(launch, 10-feature LOO IRLS logistic + Platt)',
    rows: board.map((r) => ({
      slug: r.slug,
      name: r.name,
      rank: r.rank,
      rank_lo: r.rank_lo,
      rank_hi: r.rank_hi,
      implied_value_usd: r.implied_value_usd,
      launch_odds: r.launch_odds,
      base_implied_value_usd: r.base_implied_value_usd,
      farm_steps: r.farm_steps,
      farm_net_per_hour_usd: r.farm_net_per_hour_usd,
      farm_hurdle_per_hour_usd: r.farm_hurdle_per_hour_usd,
      farm_wallet_expected_usd: r.farm_wallet_expected_usd,
      farm_opportunity_cost_usd: r.farm_opportunity_cost_usd,
      farm_verdict: r.farm_verdict,
      est_capital_usd: r.est_capital_usd,
      est_hours: r.est_hours,
      category: r.category,
      chains: r.chains,
      tvl_usd: r.tvl_usd,
      change_7d: r.change_7d,
      on_watchlist: r.on_watchlist,
    })),
  },
  null,
  2
);
writeFileSync(join(outDir, 'board.json'), boardJson, { encoding: 'utf8', mode: 0o644 });

const dataJs = `window.RADAR_DATA = ${JSON.stringify(payload)};\n`;
writeFileSync(join(outDir, 'data.js'), dataJs, { encoding: 'utf8', mode: 0o644 });

const dashSrc = join(botDir, 'dashboard');
const dashOut = join(outDir, 'dashboard');
const dashFiles = copyTree(dashSrc, dashOut);
writeFileSync(join(dashOut, 'z-data.js'), dataJs, { encoding: 'utf8', mode: 0o644 });

const shotSrc = join(botDir, 'screenshots');
const shotOut = join(outDir, 'screenshots');
const shotFiles = existsSync(shotSrc) ? copyTree(shotSrc, shotOut) : [];

const dossierBytes = buildDossier(outDir, { text_max_bytes: 65536 });
writeFileSync(join(outDir, 'dossier.json'), dossierBytes, { mode: 0o644 });

console.log(
  `token-radar: ${snapshot.protocols.length} protocols | ${payload.watchlist_count} watchlist + ${payload.discovery_count} discovery = ${board.length} ranked`
);
console.log(
  `token-radar: wrote board.json (${boardJson.length}B), data.js (${dataJs.length}B), dashboard (${dashFiles.length + 1} files), screenshots (${shotFiles.length}), dossier.json (${dossierBytes.length}B)`
);
console.log(
  `mvp12-odds: cvAUC=${diagnostics.cvOddsAuc} cvBrier=${diagnostics.cvOddsBrier} | wfAUC=${diagnostics.wfOddsAuc} wfBrier=${diagnostics.wfOddsBrier} (70/30: ${diagnostics.wf70OddsAuc}/${diagnostics.wf70OddsBrier}, 80/20: ${diagnostics.wf80OddsAuc}/${diagnostics.wf80OddsBrier})`
);
console.log(
  `mvp12-value: cvCorr=${diagnostics.cvValueCorr} cvFactor=${diagnostics.cvValueFactor}x | wfCorr=${diagnostics.wfValueCorr} wfFactor=${diagnostics.wfValueFactor}x (vs constBase=${diagnostics.wfBaselineFactor}x)`
);
console.log(
  `mvp12-board: top15DistinctMult=${diagnostics.top15DistinctMult} | top10NonDegenerateRanks=${diagnostics.top10NonDegenerateRanks}/10 | above=${diagnostics.aboveCount} below=${diagnostics.belowCount} | clamped=${diagnostics.clampedCount} | dataJs=${dataJs.length}B`
);
console.log(
  `huber-downweighted-top5: ${diagnostics.downweightedTop5.map((d) => `${d.slug}(${d.category},w=${d.weight},r=${d.logResid})`).join(', ')}`
);
