import { useEffect, useMemo, useRef, useState } from 'react';
import type { BenefitType, City, CountryData, Inputs, Lang } from './types';
import { convertTyped, rate, type Rates } from './fx';
import { BENEFIT_EFFECT, costFor, evaluate, homeTypeOf, moneyIn, moveIn, num, withHomeType, type RowKey, type RowTag } from './calc';
import { dict, initialLang } from './i18n';
import { buildReport, markShared, sendReport, sharedOn } from './share';
import { BuyForm, BuyResults, evaluateBuy, freshBuy, type BuyInputs } from './BuyView';
import { Icon, LEFT_COLOR, ROW_COLORS, Status, Tag, homeIcon, symbolSpace } from './ui';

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
  { file: 'ro', code: 'RO' },
] as const;


const BENEFIT_DEFAULTS: Partial<Record<BenefitType, Record<string, number>>> = {
  meal: { BE: 176, CA: 0, KR: 200000, PH: 2000, RO: 800 },
  eco: { BE: 21, CA: 0, KR: 0, PH: 0, RO: 0 },
  commute: { BE: 40, CA: 50, KR: 50000, PH: 1500, RO: 0 },
};

/** Landlords commonly ask for a net income of this many times the rent (rule of thumb, shown as an estimate). */
const LANDLORD_FACTOR = 3;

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
  // Phone layout: which step of the form is showing (the step after the last is the results).
  const [mStep, setMStep] = useState(0);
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
  const homeTypeListings = !!homeType && data.regions.some((r) => r.cities.some((c) => c.source === 'listings'));
  const homeTypeLive = !!homeType && data.rentType !== 'estimate'
    && data.regions.some((r) => r.cities.some((c) => !c.estimated));
  const kr = data.code === 'KR';
  const rowText = (key: RowKey) => (kr && t.rowsKR[key]) || (data.code === 'PH' && t.rowsPH[key]) || (data.code === 'RO' && t.rowsRO[key]) || t.rows[key];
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

  // Phones show one step at a time; the last "step" is the results.
  const steps = [t.where, t.v2.homeStep, t.v2.moneyStep, ...(buying ? [t.buy.step] : [])];
  const mLast = steps.length;
  const mNow = Math.min(mStep, mLast);
  const go = (n: number) => { setMStep(n); window.scrollTo({ top: 0, behavior: 'smooth' }); };
  const liveFocus = buying ? undefined : focus;

  return (
    <Shell lang={lang} setLang={setLang} nav={data.buy ? (
      <div className="mode seg" role="group" aria-label={t.buy.modeLabel}>
        {(['rent', 'buy'] as const).map((m) => (
          <button key={m} type="button" aria-pressed={mode === m} className={mode === m ? 'on' : ''} onClick={() => setMode(m)}>
            <Icon name={m === 'rent' ? 'studio' : 'house'} />{t.buy[m]}
          </button>
        ))}
      </div>
    ) : undefined}>
      <div className="intro-row">
        <div>
          <h1 className="title">{t.title1}{t.title2}{t.title3}</h1>
          <p className="intro">{buying ? t.buy.intro : t.intro}</p>
        </div>
      </div>
      {data.sample && <p className="sample">{t.sampleNotice}</p>}

      <div className="layout" data-mstep={mNow} data-mlast={mNow === mLast ? 'yes' : 'no'}>
        <form className="card form" onSubmit={(e) => e.preventDefault()}>
          <div className="m-progress" aria-hidden={mNow === mLast}>
            <div className="m-progress-lbl"><span>{t.v2.step(mNow + 1, mLast)}</span><span>{steps[mNow]}</span></div>
            <div className="m-progress-bar">{steps.map((s, i) => <b key={s} className={i <= mNow ? 'on' : ''} />)}</div>
          </div>
          <section className="step-sec" data-step="0">
            <h2 className="step"><span className="step-no">1</span>{t.where}</h2>
            <div className="two">
              <label>
                <span className="lbl">{t.country}</span>
                <select className="in" value={countryFile} onChange={(e) => switchCountry(e.target.value)}>
                  {COUNTRIES.map((c) => (
                    <option key={c.file} value={c.file}>{cache[c.file]?.name[lang] ?? { BE: lang === 'nl' ? 'België' : 'Belgium', CA: 'Canada', KR: lang === 'nl' ? 'Zuid-Korea' : 'South Korea', PH: lang === 'nl' ? 'Filipijnen' : 'Philippines', RO: lang === 'nl' ? 'Roemenië' : 'Romania' }[c.code]}</option>
                  ))}
                </select>
              </label>
              <label>
                <span className="lbl">{data.regionLabel[lang]}</span>
                <select className="in" value={region.id} onChange={(e) => pickRegion(e.target.value)}>
                  {data.regions.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                </select>
              </label>
            </div>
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
                  <label key={c.id} className={`chk ${selected.includes(c.id) ? 'on' : ''}`}>
                    <input type="checkbox" checked={selected.includes(c.id)} onChange={() => toggleCity(c.id)} />
                    <span className="grow">{c.name}{c.local && <span className="muted"> {c.local}</span>}</span>
                    <span className="num muted small">{buying ? (c.buy?.[buyInputs!.typeId] ? money(c.buy[buyInputs!.typeId].price) : '–') : money(c.rent)}</span>
                  </label>
                ))}
                {!visible.length && <p className="muted small pad">{t.noMatch}</p>}
              </div>
            </div>
          </section>

          <section className="step-sec" data-step="1">
            <h2 className="step"><span className="step-no">2</span>{t.v2.homeStep}</h2>
            {homeType && (
              <fieldset className="plain">
                <legend className="lbl">{t.homeType}</legend>
                <div className="tiles-pick">
                  {data.homeTypes!.map((h) => (
                    <label key={h.id} className={`pick ${h.id === homeType.id ? 'on' : ''}`}>
                      <input type="radio" name="hometype" className="sr" checked={h.id === homeType.id} onChange={() => setHomeTypeId(h.id)} />
                      <Icon name={homeIcon(h.id)} size={24} />
                      <span>{h.name[lang]}</span>
                    </label>
                  ))}
                </div>
                <span className="help home-hint">
                  {homeType.hint && <>{homeType.hint[lang]} </>}
                  <Tag tag={homeTypeListings ? 'listings' : homeTypeLive ? 'official' : 'estimate'} text={homeTypeListings ? t.homeTypeListings : homeTypeLive ? t.homeTypeLive : t.homeTypeEstimate} />
                </span>
              </fieldset>
            )}
            {!buying && (
              <fieldset className="plain">
                <legend className="lbl">{t.living}</legend>
                <div className="seg full" role="radiogroup" aria-label={t.living}>
                  {(['alone', 'two'] as const).map((v) => (
                    <label key={v} className={inputs.share === v ? 'on' : ''}>
                      <input type="radio" name="living" className="sr" checked={inputs.share === v} onChange={() => set({ share: v })} />
                      {v === 'alone' ? t.alone : t.v2.sharedShort}
                    </label>
                  ))}
                </div>
                <span className="help">{t.v2.sharedHelp}</span>
              </fieldset>
            )}
          </section>

          <section className="step-sec" data-step="2">
            <h2 className="step"><span className="step-no">3</span>{t.v2.moneyStep}</h2>
            <label>
              <span className="lbl">{t.salary} <span className="cur">{t.inCurrency(fmt.currencyName, fmt.symbol)}</span></span>
              <span className="money-in big" style={symbolSpace(fmt.symbol)}>
                <span aria-hidden="true">{fmt.symbol}</span>
                <input className="in num" type="number" inputMode="decimal" min="0" value={inputs.salary} aria-describedby="fx-note"
                  onChange={(e) => { set({ salary: e.target.value }); setConv(({ salary: _s, ...rest }) => rest); }} />
              </span>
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
                      <span className="money-in benefit-amt" style={symbolSpace(fmt.symbol)}>
                        <span aria-hidden="true">{fmt.symbol}</span>
                        <input className="in num" type="number" inputMode="decimal" min="0" value={b.amount} aria-label={t.perMonth(name)}
                          onChange={(e) => set({ benefits: inputs.benefits.map((x) => (x.key === b.key ? { ...x, amount: e.target.value } : x)) })} />
                      </span>
                    )}
                    <button type="button" className="icon-btn" aria-label={`${t.remove} ${name}`} onClick={() => set({ benefits: inputs.benefits.filter((x) => x.key !== b.key) })}>
                      <Icon name="x" />
                    </button>
                  </div>
                );
              })}
              <select className="in add-benefit" value="" aria-label={t.addBenefit} onChange={(e) => e.target.value && addBenefit(e.target.value as BenefitType)}>
                <option value="">{t.addBenefit}</option>
                {BENEFIT_TYPES.map((b) => <option key={b} value={b}>{t.benefitNames[b][0]}</option>)}
              </select>
            </div>
            <label>
              <span className="lbl">{buying ? t.buy.savings : t.savings} <span className="cur">{t.inCurrency(fmt.currencyName, fmt.symbol)}</span></span>
              <span className="money-in big" style={symbolSpace(fmt.symbol)}>
                <span aria-hidden="true">{fmt.symbol}</span>
                <input className="in num" type="number" inputMode="decimal" min="0" value={inputs.savings}
                  onChange={(e) => { set({ savings: e.target.value }); setConv(({ savings: _s, ...rest }) => rest); }} />
              </span>
            </label>
            {conv.savings && (
              <p className="fx-small">{t.fx.savingsFrom(fmtAny(num(conv.savings.value), conv.savings.currency), money(num(inputs.savings)))}</p>
            )}
          </section>
          {buying && (
            <div className="step-sec" data-step="3">
              <BuyForm data={data} region={region} focus={(chosen.find((c) => c.id === focusId) ?? chosen[0])} b={buyInputs!} set={setBuyInputs}
                lang={lang} symbol={fmt.symbol} money={money} />
            </div>
          )}
        </form>

        <section className="results" aria-label={t.v2.results} aria-live="polite">
          <button type="button" className="btn ghost m-only m-edit" onClick={() => go(0)}><Icon name="left" />{t.v2.editAnswers}</button>
          {!focus ? (
            <div className="card notice">{t.pickCity}</div>
          ) : buying ? (
            renderBuy()
          ) : (
            renderResults()
          )}
        </section>

        {mNow < mLast && (
          <div className="m-bar">
            {liveFocus && (
              <>
                <div className="m-live">
                  <span>{t.v2.youKeep} · {liveFocus.city.name}</span>
                  <strong className={`num v-num-${liveFocus.verdict}`}>{liveFocus.left < 0 ? '−' : ''}{money(Math.abs(liveFocus.left))}</strong>
                </div>
                <div className="m-minibar" aria-hidden="true">
                  {liveFocus.rows.filter((r) => r.value > 0).map((r) => <b key={r.key} style={{ flex: r.value, background: ROW_COLORS[r.key] }} />)}
                  {liveFocus.left > 0 && <b style={{ flex: liveFocus.left, background: LEFT_COLOR }} />}
                </div>
              </>
            )}
            <div className="m-actions">
              {mNow > 0 && <button type="button" className="btn ghost" onClick={() => go(mNow - 1)}><Icon name="left" />{t.v2.back}</button>}
              <button type="button" className="btn grow" onClick={() => go(mNow + 1)}>
                {mNow + 1 < mLast ? t.v2.next(steps[mNow + 1]) : t.v2.seeResults}<Icon name="right" />
              </button>
            </div>
          </div>
        )}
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
    const segments = f.rows.filter((r) => r.value > 0).map((r) => ({ key: r.key as RowKey | 'left', label: rowText(r.key)[0], color: ROW_COLORS[r.key], value: r.value, share: r.value / base }));
    if (f.left > 0) segments.push({ key: 'left', label: t.leftOver, color: LEFT_COLOR, value: f.left, share: f.left / base });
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
        <div className="card hero">
          <div className="ctx">
            <Icon name="pin" size={18} />
            <span>{f.city.name}</span>
            {homeType && <><span className="sep" aria-hidden="true">•</span><span>{homeType.name[lang]}</span></>}
            <span className="sep" aria-hidden="true">•</span><span>{inputs!.share === 'alone' ? t.alone : t.v2.sharedShort}</span>
          </div>
          <div className="hero-lead">{f.left >= 0 ? t.youWouldHave(f.city.name) : t.youWouldBeShort(f.city.name)}</div>
          <div className="hero-line">
            <span className={`hero-num num v-num-${f.verdict}`}>{money(Math.abs(f.left))}</span>
            <span className="hero-per">{t.afterBills}</span>
          </div>
          {conv.salary && rate(fx, data!.currency, conv.salary.currency) && (
            <div className="hero-fx">{t.fx.about(fmtAny(Math.abs(f.left) * rate(fx, data!.currency, conv.salary.currency)!, conv.salary.currency))}</div>
          )}
          <Status v={f.verdict} label={t.verdict[f.verdict]} text={t.verdictText[f.verdict]} />

          <div className="sec-h">
            <h2 className="h3">{t.v2.whereGoes(money(income.total))}</h2>
            <span className="meta">{t.salaryPlus(money(income.benefits))}</span>
          </div>
          <div className="bar" role="img" aria-label={segments.map((s) => `${s.label} ${Math.round(s.share * 100)}%`).join(', ')}>
            {segments.map((s) => <div key={s.key} className={s.key === 'left' ? 'left' : ''} style={{ width: `${s.share * 100}%`, background: s.color }} />)}
          </div>
          <ul className="legend">
            {segments.map((s) => (
              <li key={s.key} className={s.key === 'left' ? 'left' : ''}>
                <i style={{ background: s.color }} />
                <span>
                  <span className="lg-name">{s.label}</span>
                  <span className="lg-val num">{money(s.value)}<small>{Math.round(s.share * 100)}%</small></span>
                </span>
              </li>
            ))}
          </ul>
          {rent > 0 && num(inputs!.salary) < rent * LANDLORD_FACTOR && (
            <div className="note warn" role="note">
              <Icon name="warn" />
              <div>{t.v2.landlord(money(rent * LANDLORD_FACTOR), money(num(inputs!.salary)))} <Tag tag="estimate" text={t.tags.estimate} /></div>
            </div>
          )}
          <div className="tiles">
            <div className="tile"><div className="tile-lbl">{t.moneyIn}</div><div className="tile-num num">{money(income.total)}</div><div className="tile-sub">{t.salaryPlus(money(income.benefits))}{conv.salary && <><br />{t.fx.salaryWas(fmtAny(num(conv.salary.value), conv.salary.currency))}</>}</div></div>
            <div className="tile"><div className="tile-lbl">{t.costsMonth}</div><div className="tile-num num">{money(f.costs)}</div><div className="tile-sub">{t.ofMoneyIn(income.total ? `${Math.round((f.costs / income.total) * 100)}%` : '–')}</div></div>
            <div className="tile"><div className="tile-lbl">{t.moveIn}</div><div className="tile-num num">{money(move.total)}</div><div className={`tile-sub ${savings >= move.total ? 'ok' : 'warn'}`}><Icon name={savings >= move.total ? 'checkCircle' : 'warn'} size={16} />{depositNote}{t.plusFirstRent}</div></div>
          </div>
        </div>

        {results.length > 1 && (
          <div className="card pad">
            <h2 className="h3">{t.compareTitle}</h2>
            <p className="muted hint">{t.compareHint}</p>
            <div className="cmp-list" role="radiogroup" aria-label={t.compareTitle}>
              {results.map((r) => (
                <label key={r.city.id} className={`cmp ${r.city.id === f.city.id ? 'on' : ''}`}>
                  <input type="radio" name="focus" className="sr" checked={r.city.id === f.city.id} onChange={() => setFocusId(r.city.id)} />
                  <span className="cmp-name"><strong>{r.city.name}</strong><small>{t.rent} {money(r.rows[0].value)}</small></span>
                  <span className="track"><span className={`v-bg-${r.verdict}`} style={{ width: `${Math.max(0, Math.min(100, (r.left / (income.total || 1)) * 100))}%` }} /></span>
                  <span className={`cmp-val v-num-${r.verdict}`}><span className="num">{r.left < 0 ? '−' : ''}{money(Math.abs(r.left))}</span><small>{t.left} · {t.verdict[r.verdict]}</small></span>
                </label>
              ))}
            </div>
          </div>
        )}

        <div className="card costs">
          <div className="sec-h first">
            <h2 className="h3">{t.breakdownTitle(f.city.name)}</h2>
          </div>
          <p className="muted hint">{t.breakdownHint(new Date(data.updated).toLocaleDateString(lang === 'nl' ? 'nl-BE' : 'en-GB', { month: 'long', year: 'numeric' }))}</p>
          {f.rows.map((r) => {
            const [label, baseNote] = rowText(r.key);
            const range = f.city.range;
            const rentNoteFor = (c: City) => {
              const official = money(c.official ?? 0);
              switch (c.estimated) {
                case 'rooms': return t.rentRooms(official);
                case 'asking': return t.rentAsking(official);
                case 'adjusted': return t.rentAdjusted(official);
                case 'none': return t.rentHand;
                case 'few': return t.rentEstimated;
                case 'scaled': return [typedAnywhere ? t.rentScaled(homeType!.name[lang], official) : t.rentScaledFrom(official), homeType!.ratioNote?.[lang]].filter(Boolean).join('. ');
                default: return (homeType && homeType.id !== data.homeTypes![0].id ? homeType.note?.[lang] : undefined) ?? data.rentNote?.[lang] ?? baseNote;
              }
            };
            const note = r.key === 'rent' && !r.edited
              ? [rentNoteFor(f.city), f.city.source && f.city.ads ? t.rentAds(f.city.ads.toLocaleString(data.locale)) : '', f.city.source && f.city.official ? t.rentRegistered(money(f.city.official)) : '', range ? t.rentRange(money(range[0] * (inputs!.share === 'two' ? 0.5 : 1)), money(range[1] * (inputs!.share === 'two' ? 0.5 : 1))) : ''].filter(Boolean).join('. ')
              : r.key !== 'rent' && r.key !== 'other' && !r.edited
                ? costFor(data!, region!, f.city, r.key).note?.[lang] ?? baseNote
                : baseNote;
            const also = r.key !== 'other' && !r.edited && r.tag !== 'shared' ? f.city.shared?.[r.key] : undefined;
            const noteText = also ? `${note}. ${t.sharedAlso(also.reports, money(also.median))}` : note;
            const shown = r.covered ? '0' : r.edited ? inputs!.overrides[r.overrideKey] : String(Math.round(r.estimate));
            return (
              <div key={r.key} className="row">
                <span className="cbar" style={{ background: ROW_COLORS[r.key] }} />
                <div><div className="row-name">{label}</div><div className="muted small">{noteText}</div></div>
                <Tag tag={r.tag} text={t.tags[r.tag as RowTag]} />
                <div className={`money-in ${r.edited ? 'edited' : ''}`} style={symbolSpace(fmt!.symbol)}>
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
          <div className="total-row left"><span>{f.left >= 0 ? t.leftOver : t.youWouldBeShort(f.city.name)}</span><span className={`num v-num-${f.verdict}`}>{money(Math.abs(f.left))}</span></div>
          <div className="tag-help">
            {(['official', 'yearly', 'listings', 'estimate', 'shared', 'yours'] as RowTag[]).map((k) => <span key={k}><Tag tag={k} text={t.tags[k]} /> {t.tagHelp[k]}</span>)}
          </div>
        </div>

        {renderShare()}

        {tips.length > 0 && (
          <div className="tips">
            <h2 className="h3"><Icon name="bulb" />{t.tipsTitle}</h2>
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

function Logo() {
  // Four slices of a budget bar: rent, food, energy and what is left.
  return (
    <span className="logo" aria-hidden="true">
      <span className="logo-bar">
        <b style={{ width: '44%', background: ROW_COLORS.rent }} />
        <b style={{ width: '18%', background: ROW_COLORS.food }} />
        <b style={{ width: '10%', background: ROW_COLORS.energy }} />
        <b style={{ flex: 1, background: '#2BB04A' }} />
      </span>
    </span>
  );
}

type Theme = 'light' | 'dark';
/** The theme the visitor picked last time, else what their device prefers. */
function initialTheme(): Theme {
  const saved = localStorage.getItem('livora.theme');
  if (saved === 'light' || saved === 'dark') return saved;
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function Shell({ lang, setLang, nav, children }: { lang: Lang; setLang: (l: Lang) => void; nav?: React.ReactNode; children: React.ReactNode }) {
  const d = dict[lang];
  const [theme, setTheme] = useState<Theme>(initialTheme);
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  const flip = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    localStorage.setItem('livora.theme', next);
    setTheme(next);
  };
  return (
    <div className="page">
      <header className="header">
        <div className="header-in">
          <div className="brand">
            <Logo />
            <span className="brand-name">Livora</span>
          </div>
          {nav && <div className="header-nav">{nav}</div>}
          <div className="header-actions">
            <button type="button" className="theme-btn" onClick={flip} aria-label={theme === 'dark' ? d.v2.toLight : d.v2.toDark} title={theme === 'dark' ? d.v2.toLight : d.v2.toDark}>
              <Icon name={theme === 'dark' ? 'sun' : 'moon'} />
            </button>
            <div className="lang seg" role="group" aria-label="Language">
              {(['en', 'nl'] as Lang[]).map((l) => (
                <button key={l} type="button" aria-pressed={lang === l} className={lang === l ? 'on' : ''} onClick={() => setLang(l)}>{l.toUpperCase()}</button>
              ))}
            </div>
            <a className="coffee" href={COFFEE_URL} target="_blank" rel="noopener noreferrer" aria-label={d.supportAria}>
              <CoffeeIcon />
              <span className="coffee-label">{d.support}</span>
            </a>
          </div>
        </div>
      </header>
      <main className="main">{children}</main>
      <footer className="footer">
        <div>
          <p>{d.footer}</p>
          <p className="version">{d.v2.version}</p>
        </div>
        <a className="coffee" href={COFFEE_URL} target="_blank" rel="noopener noreferrer" aria-label={d.supportAria}>
          <CoffeeIcon />
          <span>{d.supportFooter}</span>
        </a>
      </footer>
    </div>
  );
}
