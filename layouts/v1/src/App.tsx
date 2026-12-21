import { useEffect, useMemo, useRef, useState } from 'react';
import type { BenefitType, City, CountryData, Inputs, Lang } from './types';
import { convertTyped, rate, type Rates } from './fx';
import { BENEFIT_EFFECT, costFor, evaluate, homeTypeOf, moneyIn, moveIn, num, withHomeType, type RowKey, type RowTag } from './calc';
import { dict, initialLang } from './i18n';
import { buildReport, markShared, sendReport, sharedOn } from './share';
import { BuyForm, BuyResults, evaluateBuy, freshBuy, type BuyInputs } from './BuyView';

/** The three places with the most leases (the main towns), else the first three. */
// Start with the places that have the most data behind them: most leases, or
// else an official figure rather than an estimate.
function defaultPicks(cities: City[]) {
  const weight = (c: City) => c.leases ?? (c.estimated ? 0 : 1);
  const ranked = [...cities].sort((a, b) => weight(b) - weight(a));
  return ranked.slice(0, 3).map((c) => c.id);
}

const COUNTRIES = [
  { file: 'be', code: 'BE' },
  { file: 'ca', code: 'CA' },
  { file: 'kr', code: 'KR' },
  { file: 'ph', code: 'PH' },
] as const;

const ROW_COLORS: Record<RowKey, string> = {
  rent: '#E2663B', util: '#F2A07B', energy: '#F4C77A', internet: '#9DB8EC',
  mobile: '#6E92DB', food: '#B9A3E6', transport: '#6CC3D0', other: '#C8C0B3',
};

const BENEFIT_DEFAULTS: Partial<Record<BenefitType, Record<string, number>>> = {
  meal: { BE: 176, CA: 0, KR: 200000, PH: 2000 },
  eco: { BE: 21, CA: 0, KR: 0, PH: 0 },
  commute: { BE: 40, CA: 50, KR: 50000, PH: 1500 },
};

const BENEFIT_TYPES: BenefitType[] = ['meal', 'eco', 'car', 'phone', 'commute', 'other'];

/** An amount the user typed, kept in the currency they typed it in, while
 *  the field shows it converted to the chosen country's currency. */
interface Typed { currency: string; value: string }
/** What was converted on the last country change, per field. A field drops
 *  out as soon as the user types in it, since the value is then theirs. */
interface Conversion { salary?: Typed; savings?: Typed; benefits?: boolean; failed?: string }

function freshInputs(data: CountryData): Inputs {
  return {
    salary: String(data.defaults.salary),
    savings: String(data.defaults.savings),
    share: 'alone',
    benefits: data.code === 'BE' ? [{ key: 1, type: 'meal', amount: '176' }] : [],
    overrides: {},
  };
}

export default function App() {
  const [lang, setLang] = useState<Lang>(initialLang);
  const t = dict[lang];
  const [countryFile, setCountryFile] = useState<string>('be');
  const [cache, setCache] = useState<Record<string, CountryData>>({});
  const [error, setError] = useState(false);
  const rawData = cache[countryFile];
  // Kind of home (studio, flat, house...): every city's rent is set for it.
  const [homeTypeId, setHomeTypeId] = useState('');
  const data = useMemo(() => rawData && withHomeType(rawData, homeTypeId), [rawData, homeTypeId]);

  const [regionId, setRegionId] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [focusId, setFocusId] = useState('');
  const [query, setQuery] = useState('');
  const [inputs, setInputs] = useState<Inputs | null>(null);
  const [nextKey, setNextKey] = useState(2);
  // Rent or buy. Buying is only offered where the data has sale prices.
  const [mode, setMode] = useState<'rent' | 'buy'>('rent');
  const [buyInputs, setBuyInputs] = useState<BuyInputs | null>(null);
  // Opt-in sharing: unticked by default, and reset whenever the city changes.
  const [shareAgree, setShareAgree] = useState(false);
  const [shareState, setShareState] = useState<'idle' | 'sending' | 'done' | 'error'>('idle');
  useEffect(() => { setShareAgree(false); setShareState('idle'); }, [focusId, countryFile]);

  // Exchange rates (ECB, saved at build time) to carry the income across countries.
  const [fx, setFx] = useState<Rates | null>(null);
  useEffect(() => {
    fetch('./data/fx.json').then((r) => (r.ok ? r.json() : null)).then(setFx).catch(() => setFx(null));
  }, []);
  const [conv, setConv] = useState<Conversion>({});
  // What the user had typed when they switched country, applied once the new
  // country's data has loaded.
  const carry = useRef<{ currency: string; inputs: Inputs; untouched: boolean; conv: Conversion } | null>(null);

  useEffect(() => {
    document.documentElement.lang = lang;
    localStorage.setItem('livora.lang', lang);
  }, [lang]);

  useEffect(() => {
    if (cache[countryFile]) return;
    setError(false);
    fetch(`./data/${countryFile}.json`)
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((d: CountryData) => setCache((c) => ({ ...c, [countryFile]: d })))
      .catch(() => setError(true));
  }, [countryFile, cache]);

  // Start each country on its first region with its first three places ticked.
  useEffect(() => {
    const data = rawData;
    if (!data) return;
    setHomeTypeId(data.homeTypes?.[0]?.id ?? '');
    setBuyInputs(data.buy ? freshBuy(data) : null);
    if (!data.buy) setMode('rent');
    const region = data.regions[0];
    setRegionId(region.id);
    const picks = defaultPicks(region.cities);
    setSelected(picks);
    setFocusId(picks[0]);
    setQuery('');
    const fresh = freshInputs(data);
    const c = carry.current;
    carry.current = null;
    if (!c || c.untouched || c.currency === data.currency) {
      // Defaults are typical figures for each country: switch them along.
      if (c && !c.untouched) { setInputs({ ...fresh, salary: c.inputs.salary, savings: c.inputs.savings, benefits: c.inputs.benefits, share: c.inputs.share }); setConv(c.conv); return; }
      setInputs(fresh);
      setConv({});
      return;
    }
    // Convert what the user typed. Start from the amount as they first typed
    // it, so going Belgium > Korea > Canada doesn't add up rounding.
    const toPerEuro = rate(fx, 'EUR', data.currency);
    const next: Conversion = {};
    const carryField = (field: 'salary' | 'savings'): string | null => {
      const from = c.conv[field] ?? { currency: c.currency, value: c.inputs[field] };
      if (from.currency === data.currency) return from.value;
      const r = rate(fx, from.currency, data.currency);
      if (r === null || toPerEuro === null) return null;
      next[field] = from;
      return convertTyped(from.value, r, toPerEuro);
    };
    const salary = carryField('salary');
    const savings = carryField('savings');
    const r = rate(fx, c.currency, data.currency);
    if (salary === null || savings === null || r === null || toPerEuro === null) {
      setInputs(fresh);
      setConv({ failed: c.currency });
      return;
    }
    const benefits = c.inputs.benefits.map((b) => ({ ...b, amount: convertTyped(b.amount, r, toPerEuro) }));
    if (benefits.some((b) => BENEFIT_EFFECT[b.type] === 'add' && num(b.amount) > 0)) next.benefits = true;
    setInputs({ ...fresh, salary, savings, benefits, share: c.inputs.share });
    setConv(next);
    // fx is read once per country change; a late rates file shouldn't reset the form.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rawData]);

  const region = data?.regions.find((r) => r.id === regionId) ?? data?.regions[0];

  const fmt = useMemo(() => {
    if (!data) return null;
    const nf = new Intl.NumberFormat(data.locale, { style: 'currency', currency: data.currency, maximumFractionDigits: 0 });
    const symbol = nf.formatToParts(0).find((p) => p.type === 'currency')?.value ?? data.currency;
    let currencyName = data.currency;
    try { currencyName = new Intl.DisplayNames([lang === 'nl' ? 'nl-BE' : 'en-GB'], { type: 'currency' }).of(data.currency) ?? data.currency; } catch { /* keep code */ }
    return { money: (n: number) => nf.format(Math.round(n)), symbol, currencyName };
  }, [data, lang]);

  /** Format an amount in any currency, in the reader's language. */
  const fmtAny = (n: number, currency: string, digits = 0) =>
    new Intl.NumberFormat(lang === 'nl' ? 'nl-BE' : 'en-GB', { style: 'currency', currency, maximumFractionDigits: digits, minimumFractionDigits: 0 }).format(n);

  if (error) return <Shell lang={lang} setLang={setLang}><p className="card notice">{t.loadError}</p></Shell>;
  if (!data || !region || !inputs || !fmt) return <Shell lang={lang} setLang={setLang}><p className="card notice">{t.loading}</p></Shell>;

  const money = fmt.money;
  const buying = mode === 'buy' && !!data.buy && !!buyInputs;
  const homeType = homeTypeOf(data, homeTypeId);
  // Whether the source has figures for this home type anywhere in the country.
  const typedAnywhere = !!homeType && !!rawData?.regions.some((r) => r.cities.some((c) => c.types?.[homeType.id]));
  // Whether rents for this home type come from the data (in some places at
  // least), rather than all being scaled estimates.
  const homeTypeLive = !!homeType && data.rentType !== 'estimate'
    && data.regions.some((r) => r.cities.some((c) => !c.estimated));
  const kr = data.code === 'KR';
  const rowText = (key: RowKey) => (kr && t.rowsKR[key]) || (data.code === 'PH' && t.rowsPH[key]) || t.rows[key];
  const income = moneyIn(inputs);
  const chosen = region.cities.filter((c) => selected.includes(c.id));
  const results = chosen.map((c) => evaluate(data, region, c, inputs));
  const focus = results.find((r) => r.city.id === focusId) ?? results[0];
  const q = query.trim().toLowerCase();
  const visible = region.cities.filter((c) => c.name.toLowerCase().includes(q) || (c.local ?? '').includes(q));

  const set = (patch: Partial<Inputs>) => setInputs({ ...inputs, ...patch });
  const switchCountry = (file: string) => {
    if (file === countryFile) return;
    const untouched = inputs.salary === String(data.defaults.salary) && inputs.savings === String(data.defaults.savings);
    carry.current = { currency: data.currency, inputs, untouched, conv };
    setCountryFile(file);
  };
  const pickRegion = (id: string) => {
    const r = data.regions.find((x) => x.id === id)!;
    setRegionId(r.id);
    const picks = defaultPicks(r.cities);
    setSelected(picks);
    setFocusId(picks[0]);
    setQuery('');
  };
  const toggleCity = (id: string) => {
    if (selected.includes(id)) setSelected(selected.filter((x) => x !== id));
    else {
      setSelected([...selected, id]);
      if (!selected.length) setFocusId(id);
    }
  };
  const addBenefit = (type: BenefitType) => {
    const amount = BENEFIT_DEFAULTS[type]?.[data.code] ?? 0;
    set({ benefits: [...inputs.benefits, { key: nextKey, type, amount: String(amount) }] });
    setNextKey(nextKey + 1);
  };

  return (
    <Shell lang={lang} setLang={setLang}>
      <h1 className="title">{t.title1}<span className="accent">{t.title2}</span>{t.title3}</h1>
      <p className="intro">{buying ? t.buy.intro : t.intro}</p>
      {data.buy && (
        <div className="mode" role="group" aria-label={t.buy.modeLabel}>
          <span className="mode-lbl">{t.buy.modeLabel}</span>
          {(['rent', 'buy'] as const).map((m) => (
            <button key={m} type="button" aria-pressed={mode === m} className={mode === m ? 'on' : ''} onClick={() => setMode(m)}>{t.buy[m]}</button>
          ))}
        </div>
      )}
      {data.sample && <p className="sample">{t.sampleNotice}</p>}

      <div className="layout">
        <form className="card form" onSubmit={(e) => e.preventDefault()}>
          <section className="stack">
            <h2 className="step"><span className="step-no">1</span>{t.where}</h2>
            <label>
              <span className="lbl">{t.country}</span>
              <select className="in" value={countryFile} onChange={(e) => switchCountry(e.target.value)}>
                {COUNTRIES.map((c) => (
                  <option key={c.file} value={c.file}>{cache[c.file]?.name[lang] ?? { BE: lang === 'nl' ? 'België' : 'Belgium', CA: 'Canada', KR: lang === 'nl' ? 'Zuid-Korea' : 'South Korea', PH: lang === 'nl' ? 'Filipijnen' : 'Philippines' }[c.code]}</option>
                ))}
              </select>
            </label>
            <label>
              <span className="lbl">{data.regionLabel[lang]}</span>
              <select className="in" value={region.id} onChange={(e) => pickRegion(e.target.value)}>
                {data.regions.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
              </select>
            </label>
            {homeType && (
              <label>
                <span className="lbl">{t.homeType}</span>
                <select className="in" value={homeType.id} onChange={(e) => setHomeTypeId(e.target.value)}>
                  {data.homeTypes!.map((h) => <option key={h.id} value={h.id}>{h.name[lang]}</option>)}
                </select>
                <span className="muted small home-hint">
                  {homeType.hint && <>{homeType.hint[lang]} </>}
                  <b className={`tag-text-${homeTypeLive ? 'official' : 'estimate'}`}>{homeTypeLive ? t.homeTypeLive : t.homeTypeEstimate}</b>
                </span>
              </label>
            )}
            <div>
              <label>
                <span className="lbl">{t.citiesLabel}</span>
                <input className="in" type="search" placeholder={t.search(region.cities.length, region.name)} value={query} onChange={(e) => setQuery(e.target.value)} />
              </label>
              <div className="list-bar">
                <span>{t.selected(chosen.length)}</span>
                <span>
                  <button type="button" className="lnk" onClick={() => { setSelected(region.cities.map((c) => c.id)); if (!selected.length) setFocusId(region.cities[0].id); }}>{t.selectAll}</button>
                  <button type="button" className="lnk" onClick={() => setSelected([])}>{t.clear}</button>
                </span>
              </div>
              <div className="city-list">
                {visible.map((c) => (
                  <label key={c.id} className="chk">
                    <input type="checkbox" checked={selected.includes(c.id)} onChange={() => toggleCity(c.id)} />
                    <span className="grow">{c.name}{c.local && <span className="muted"> {c.local}</span>}</span>
                    <span className="num muted small">{buying ? (c.buy?.[buyInputs!.typeId] ? money(c.buy[buyInputs!.typeId].price) : '–') : money(c.rent)}</span>
                  </label>
                ))}
                {!visible.length && <p className="muted small pad">{t.noMatch}</p>}
              </div>
            </div>
          </section>

          <section className="stack">
            <h2 className="step"><span className="step-no">2</span>{t.income}</h2>
            <label>
              <span className="lbl">{t.salary} <span className="cur">{t.inCurrency(fmt.currencyName, fmt.symbol)}</span></span>
              <input className="in num" type="number" inputMode="decimal" min="0" value={inputs.salary} aria-describedby="fx-note"
                onChange={(e) => { set({ salary: e.target.value }); setConv(({ salary: _s, ...rest }) => rest); }} />
            </label>
            {renderConversion()}
            <div>
              <span className="lbl">{t.benefits}</span>
              {inputs.benefits.map((b) => {
                const [name, note] = t.benefitNames[b.type];
                return (
                  <div key={b.key} className="benefit">
                    <div className="grow"><strong>{name}</strong><div className="muted small">{note}</div></div>
                    {BENEFIT_EFFECT[b.type] === 'add' && (
                      <input className="in num benefit-amt" type="number" inputMode="decimal" min="0" value={b.amount} aria-label={t.perMonth(name)}
                        onChange={(e) => set({ benefits: inputs.benefits.map((x) => (x.key === b.key ? { ...x, amount: e.target.value } : x)) })} />
                    )}
                    <button type="button" className="icon-btn" aria-label={`${t.remove} ${name}`} onClick={() => set({ benefits: inputs.benefits.filter((x) => x.key !== b.key) })}>
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
                    </button>
                  </div>
                );
              })}
              <select className="in add-benefit" value="" aria-label={t.addBenefit} onChange={(e) => e.target.value && addBenefit(e.target.value as BenefitType)}>
                <option value="">{t.addBenefit}</option>
                {BENEFIT_TYPES.map((b) => <option key={b} value={b}>{t.benefitNames[b][0]}</option>)}
              </select>
            </div>
            {!buying && <label>
              <span className="lbl">{t.living}</span>
              <select className="in" value={inputs.share} onChange={(e) => set({ share: e.target.value as Inputs['share'] })}>
                <option value="alone">{t.alone}</option>
                <option value="two">{t.shared}</option>
              </select>
            </label>}
            <label>
              <span className="lbl">{buying ? t.buy.savings : t.savings} <span className="cur">{t.inCurrency(fmt.currencyName, fmt.symbol)}</span></span>
              <input className="in num" type="number" inputMode="decimal" min="0" value={inputs.savings}
                onChange={(e) => { set({ savings: e.target.value }); setConv(({ savings: _s, ...rest }) => rest); }} />
            </label>
            {conv.savings && (
              <p className="fx-small">{t.fx.savingsFrom(fmtAny(num(conv.savings.value), conv.savings.currency), money(num(inputs.savings)))}</p>
            )}
          </section>
          {buying && (
            <BuyForm data={data} region={region} focus={(chosen.find((c) => c.id === focusId) ?? chosen[0])} b={buyInputs!} set={setBuyInputs}
              lang={lang} symbol={fmt.symbol} money={money} />
          )}
        </form>

        <section className="results" aria-label="Results" aria-live="polite">
          {!focus ? (
            <div className="card notice">{t.pickCity}</div>
          ) : buying ? (
            renderBuy()
          ) : (
            renderResults()
          )}
        </section>
      </div>
    </Shell>
  );

  function renderBuy() {
    const alone = { ...inputs!, share: 'alone' as const };
    const ctx = {
      data: data!, region: region!, b: buyInputs!,
      salary: num(inputs!.salary), income: income.total, savings: num(inputs!.savings),
      living: (c: City) => evaluate(data!, region!, c, alone).rows.filter((r) => r.key !== 'rent').reduce((s, r) => s + r.value, 0),
    };
    const places = chosen.map((c) => evaluateBuy(ctx, c));
    const f = places.find((p) => p.city.id === focusId) ?? places[0];
    return (
      <>
        <BuyResults ctx={ctx} places={places} focus={f} rent={(c) => evaluate(data!, region!, c, alone).rows[0].value}
          set={setBuyInputs} setFocus={setFocusId} lang={lang} symbol={fmt!.symbol} money={money} />
        {renderSources()}
      </>
    );
  }

  function renderSources() {
    if (!data!.sources.length) return null;
    return (
      <div className="sources">
        <h2 className="h3">{t.sources}</h2>
        <ul>{data!.sources.map((s) => <li key={s.url}><a href={s.url} target="_blank" rel="noreferrer">{s.name}</a>: {s.covers}</li>)}</ul>
      </div>
    );
  }

  /** The box under the salary that says the amount was converted, and how. */
  function renderConversion() {
    if (conv.failed) return <p id="fx-note" className="fx fx-warn" role="status">{t.fx.failed(conv.failed, fmt!.currencyName)}</p>;
    const from = conv.salary;
    if (!from) return null;
    const r = rate(fx, from.currency, data!.currency)!;
    // Show the rate the readable way round: 1 of the bigger unit.
    const [one, other, x] = r >= 1 ? [from.currency, data!.currency, r] : [data!.currency, from.currency, 1 / r];
    const rateText = `${fmtAny(1, one)} = ${fmtAny(x, other, x < 10 ? 4 : 2)}`;
    const date = new Date(fx!.date).toLocaleDateString(lang === 'nl' ? 'nl-BE' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
    return (
      <div id="fx-note" className="fx" role="status">
        <div className="fx-head">{t.fx.title}</div>
        <div className="fx-line num">
          <span className="fx-from">{fmtAny(num(from.value), from.currency)}</span>
          <span aria-hidden="true" className="fx-arrow">→</span>
          <span className="fx-to">{money(num(inputs!.salary))}</span>
        </div>
        <div className="fx-small">
          {t.fx.rate(rateText)} · <a href={fx!.url} target="_blank" rel="noreferrer">{t.fx.source(fx!.source, date)}</a>
        </div>
        {conv.benefits && <div className="fx-small">{t.fx.benefitsToo}</div>}
        <div className="fx-small">{t.fx.edit}</div>
      </div>
    );
  }

  function renderShare() {
    const f = focus!;
    // Shared rents are kept for the default home type only: the report has no
    // field for the kind of home, and mixing them would skew the medians.
    const report = buildReport(data!.code, region!.id, f.city.id, inputs!.share, f.city.homeType ? f.rows.filter((r) => r.key !== 'rent') : f.rows);
    const place = { country: data!.code, region_id: region!.id, city_id: f.city.id };
    const before = sharedOn(place);
    const share = async () => {
      if (!report) return;
      setShareState('sending');
      try {
        await sendReport(report);
        markShared(report);
        setShareState('done');
      } catch {
        setShareState('error');
      }
    };
    return (
      <div className="card share">
        <h2 className="h3">{t.share.title}</h2>
        <p>{t.share.intro(f.city.name)}</p>
        <ul className="share-facts">
          <li>{t.share.sent}</li>
          <li><strong>{t.share.never}</strong></li>
        </ul>
        {shareState === 'done' ? <p className="share-ok">{t.share.thanks}</p>
          : before ? <p className="share-ok">{t.share.already(before)}</p>
          : (
            <>
              <label className="share-agree">
                <input type="checkbox" checked={shareAgree} onChange={(e) => setShareAgree(e.target.checked)} />
                <span>{t.share.agree}</span>
              </label>
              <div className="share-actions">
                <button type="button" className="btn" disabled={!shareAgree || !report || shareState === 'sending'} onClick={share}>
                  {shareState === 'sending' ? t.share.sending : t.share.button}
                </button>
                {!report && <span className="muted small">{t.share.nothing}</span>}
                {shareState === 'error' && <span className="warn small">{t.share.failed}</span>}
              </div>
            </>
          )}
      </div>
    );
  }

  // A plain render function, not a component: a component defined inside App
  // would remount on every keystroke and the inputs would lose focus.
  function renderResults() {
    const f = focus!;
    const base = Math.max(income.total, f.costs) || 1;
    const segments = f.rows.filter((r) => r.value > 0).map((r) => ({ key: r.key, label: rowText(r.key)[0], color: ROW_COLORS[r.key], share: r.value / base }));
    if (f.left > 0) segments.push({ key: 'left' as RowKey, label: t.leftOver, color: '#5FBF86', share: f.left / base });
    const rent = f.rows[0].value;
    const move = moveIn(data, region!, rent, inputs!, f.city);
    const savings = num(inputs!.savings);
    const depositNote = data.deposit.kind === 'amount'
      ? t.depositAmount(money(move.deposit))
      : region!.deposit ? t.depositMonths(region!.deposit) : t.noDeposit;
    const tips: string[] = [];
    const cheapest = [...region!.cities].sort((a, b) => a.rent - b.rent)[0];
    const factor = inputs!.share === 'two' ? 0.5 : 1;
    if (cheapest.id !== f.city.id && cheapest.rent < f.city.rent) tips.push(t.tipCheaper(cheapest.name, money((f.city.rent - cheapest.rent) * factor), f.city.name));
    if (inputs!.share === 'alone') {
      const shareable = f.rows.filter((r) => ['rent', 'util', 'energy', 'internet'].includes(r.key)).reduce((s, r) => s + r.value, 0);
      tips.push(t.tipShare(money(shareable / 2)));
    }
    if (savings < move.total) tips.push(t.tipSave(money(move.total - savings), f.left > 0 ? Math.ceil((move.total - savings) / f.left) : null));

    return (
      <>
        <div className="hero">
          <div className="hero-top">
            <div>
              <div className="hero-lead">{f.left >= 0 ? t.youWouldHave(f.city.name) : t.youWouldBeShort(f.city.name)}</div>
              <div className="hero-num num">{money(Math.abs(f.left))}</div>
              <div className="hero-lead">{t.afterBills}</div>
              {conv.salary && rate(fx, data!.currency, conv.salary.currency) && (
                <div className="hero-fx">{t.fx.about(fmtAny(Math.abs(f.left) * rate(fx, data!.currency, conv.salary.currency)!, conv.salary.currency))}</div>
              )}
            </div>
            <span className={`pill v-${f.verdict}`}>{t.verdict[f.verdict]}</span>
          </div>
          <p className="hero-text">{t.verdictText[f.verdict]}</p>
          <div className="bar" role="img" aria-label={segments.map((s) => `${s.label} ${Math.round(s.share * 100)}%`).join(', ')}>
            {segments.map((s) => <div key={s.key} style={{ width: `${s.share * 100}%`, background: s.color }} />)}
          </div>
          <div className="legend">
            {segments.map((s) => <span key={s.key}><i style={{ background: s.color }} />{s.label}</span>)}
          </div>
          <div className="tiles">
            <div className="tile"><div className="tile-lbl">{t.moneyIn}</div><div className="tile-num num">{money(income.total)}</div><div className="tile-sub">{t.salaryPlus(money(income.benefits))}{conv.salary && <><br />{t.fx.salaryWas(fmtAny(num(conv.salary.value), conv.salary.currency))}</>}</div></div>
            <div className="tile"><div className="tile-lbl">{t.costsMonth}</div><div className="tile-num num">{money(f.costs)}</div><div className="tile-sub">{t.ofMoneyIn(income.total ? `${Math.round((f.costs / income.total) * 100)}%` : '–')}</div></div>
            <div className="tile"><div className="tile-lbl">{t.moveIn}</div><div className="tile-num num">{money(move.total)}</div><div className={`tile-sub ${savings >= move.total ? 'ok' : 'warn'}`}>{depositNote}{t.plusFirstRent}</div></div>
          </div>
        </div>

        {results.length > 1 && (
          <div>
            <h2 className="h2">{t.compareTitle}</h2>
            <p className="muted hint">{t.compareHint}</p>
            <div className="compare">
              {results.map((r) => (
                <label key={r.city.id} className={`city-card ${r.city.id === f.city.id ? 'on' : ''}`}>
                  <span className="city-card-top"><strong>{r.city.name}</strong>
                    <input type="radio" name="focus" checked={r.city.id === f.city.id} onChange={() => setFocusId(r.city.id)} />
                  </span>
                  <span className={`city-card-num num v-text-${r.verdict}`}>{money(r.left)}</span>
                  <span className="muted small">{t.left} · {t.rent} {money(r.rows[0].value)}</span>
                  <span className="mini"><span className={`v-bg-${r.verdict}`} style={{ width: `${Math.min(100, (r.costs / (income.total || 1)) * 100)}%` }} /></span>
                  <span className={`small strong v-text-${r.verdict}`}>{t.verdict[r.verdict]}</span>
                </label>
              ))}
            </div>
          </div>
        )}

        <div className="card">
          <h2 className="h2">{t.breakdownTitle(f.city.name)}</h2>
          <p className="muted hint">{t.breakdownHint(new Date(data.updated).toLocaleDateString(lang === 'nl' ? 'nl-BE' : 'en-GB', { month: 'long', year: 'numeric' }))}</p>
          {f.rows.map((r) => {
            const [label, baseNote] = rowText(r.key);
            const range = f.city.range;
            const rentNoteFor = (c: City) => {
              const official = money(c.official ?? 0);
              switch (c.estimated) {
                case 'rooms': return t.rentRooms(official);
                case 'adjusted': return t.rentAdjusted(official);
                case 'none': return t.rentHand;
                case 'few': return t.rentEstimated;
                case 'scaled': return [typedAnywhere ? t.rentScaled(homeType!.name[lang], official) : t.rentScaledFrom(official), homeType!.ratioNote?.[lang]].filter(Boolean).join('. ');
                default: return (homeType && homeType.id !== data.homeTypes![0].id ? homeType.note?.[lang] : undefined) ?? data.rentNote?.[lang] ?? baseNote;
              }
            };
            const note = r.key === 'rent' && !r.edited
              ? [rentNoteFor(f.city), range ? t.rentRange(money(range[0] * (inputs!.share === 'two' ? 0.5 : 1)), money(range[1] * (inputs!.share === 'two' ? 0.5 : 1))) : ''].filter(Boolean).join('. ')
              : r.key !== 'rent' && r.key !== 'other' && !r.edited
                ? costFor(data!, region!, f.city, r.key).note?.[lang] ?? baseNote
                : baseNote;
            const also = r.key !== 'other' && !r.edited && r.tag !== 'shared' ? f.city.shared?.[r.key] : undefined;
            const noteText = also ? `${note}. ${t.sharedAlso(also.reports, money(also.median))}` : note;
            const shown = r.covered ? '0' : r.edited ? inputs!.overrides[r.overrideKey] : String(Math.round(r.estimate));
            return (
              <div key={r.key} className="row">
                <span className="dot" style={{ background: ROW_COLORS[r.key] }} />
                <div><div className="strong">{label}</div><div className="muted small">{noteText}</div></div>
                <span className={`tag tag-${r.tag}`}>{t.tags[r.tag as RowTag]}</span>
                <div className="money-in">
                  <span aria-hidden="true">{fmt!.symbol}</span>
                  <input className="in num" type="number" inputMode="decimal" min="0" value={shown} disabled={r.covered} aria-label={t.perMonth(label)}
                    onChange={(e) => set({ overrides: { ...inputs!.overrides, [r.overrideKey]: e.target.value } })} />
                </div>
                <span>{r.edited && (
                  <button type="button" className="lnk" aria-label={t.resetLabel(label)} onClick={() => {
                    const { [r.overrideKey]: _drop, ...rest } = inputs!.overrides;
                    set({ overrides: rest });
                  }}>{t.reset}</button>
                )}</span>
              </div>
            );
          })}
          <div className="total-row"><span>{t.totalMonth}</span><span className="num">{money(f.costs)}</span></div>
          <div className="tag-help">
            {(['official', 'yearly', 'estimate', 'shared', 'yours'] as RowTag[]).map((k) => <span key={k}><b className={`tag-text-${k}`}>{t.tags[k]}</b> {t.tagHelp[k]}</span>)}
          </div>
        </div>

        {renderShare()}

        {tips.length > 0 && (
          <div className="tips">
            <h2 className="h3">{t.tipsTitle}</h2>
            {tips.map((tip) => <p key={tip}>{tip}</p>)}
          </div>
        )}

        {renderSources()}
      </>
    );
  }
}

const COFFEE_URL = 'https://buymeacoffee.com/thequietbyte';

function CoffeeIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M17 8h1a4 4 0 0 1 0 8h-1" /><path d="M3 8h14v9a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V8z" /><path d="M6 2v2" /><path d="M10 2v2" /><path d="M14 2v2" />
    </svg>
  );
}

function Shell({ lang, setLang, children }: { lang: Lang; setLang: (l: Lang) => void; children: React.ReactNode }) {
  return (
    <div className="page">
      <header className="header">
        <div className="brand">
          <div className="logo" aria-hidden="true">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#F4A77F" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 21V5a2 2 0 0 1 2-2h9l5 5v13" /><path d="M2 21h20" /><circle cx="14.5" cy="13" r="1" /></svg>
          </div>
          <span className="brand-name">Livora</span>
        </div>
        <div className="header-actions">
          <a className="coffee" href={COFFEE_URL} target="_blank" rel="noopener noreferrer" aria-label={dict[lang].supportAria}>
            <CoffeeIcon />
            <span className="coffee-label">{dict[lang].support}</span>
          </a>
          <div className="lang" role="group" aria-label="Language">
            {(['en', 'nl'] as Lang[]).map((l) => (
              <button key={l} type="button" aria-pressed={lang === l} className={lang === l ? 'on' : ''} onClick={() => setLang(l)}>{l.toUpperCase()}</button>
            ))}
          </div>
        </div>
      </header>
      <main className="main">{children}</main>
      <footer className="footer">
        <p>{dict[lang].footer}</p>
        <p><a href={COFFEE_URL} target="_blank" rel="noopener noreferrer">{dict[lang].supportFooter}</a></p>
      </footer>
    </div>
  );
}
