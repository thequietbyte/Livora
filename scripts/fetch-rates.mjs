// Fetch the euro reference rates the European Central Bank publishes every
// working day and save them to public/data/fx.json. The site uses them to
// convert a salary when someone switches to a country with another currency.
//
// Runs before every build (npm "prebuild"). If the ECB can't be reached the
// build carries on with the rates already in the file; pass --strict (used by
// the weekly workflow) to fail instead.
import { readFile, writeFile } from 'node:fs/promises';

const URL_ = 'https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml';
const OUT = new URL('../public/data/fx.json', import.meta.url);
const strict = process.argv.includes('--strict');

try {
  const res = await fetch(URL_, { signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const xml = await res.text();
  const date = xml.match(/time=['"](\d{4}-\d{2}-\d{2})['"]/)?.[1];
  const rates = {};
  for (const m of xml.matchAll(/currency=['"]([A-Z]{3})['"]\s+rate=['"]([\d.]+)['"]/g)) rates[m[1]] = Number(m[2]);
  if (!date || !rates.KRW || !rates.CAD || !rates.PHP || !rates.RON) throw new Error('unexpected file format');
  const data = { base: 'EUR', date, source: 'European Central Bank', url: 'https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html', rates };
  await writeFile(OUT, JSON.stringify(data, null, 1) + '\n');
  console.log(`Exchange rates of ${date} saved (${Object.keys(rates).length} currencies).`);
} catch (err) {
  const kept = await readFile(OUT, 'utf8').then((s) => JSON.parse(s).date).catch(() => null);
  const msg = `Could not fetch ECB rates (${err.message}); ${kept ? `keeping rates of ${kept}` : 'no rates file yet'}.`;
  if (strict) { console.error(msg); process.exit(1); }
  console.warn(msg);
}
