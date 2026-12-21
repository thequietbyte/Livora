import type { City, CountryData, Lang, Region } from './types';
import { beRegionOf, buyAt, maxPrice, type BuyAssumptions, type BuyResult } from './buy';
import { num, verdict, type RowTag, type Verdict } from './calc';
import type { BuyRow } from './i18n';
import { dict } from './i18n';
import { Icon, LEFT_COLOR, LIVING_COLOR, ONCE_COLORS, ROW_COLORS, Status, Tag, homeIcon, symbolSpace } from './ui';

/** What the user set for "Can I buy?". Optional fields: unset means our figure. */
export interface BuyInputs {
  typeId: string;
  onlyHome: boolean;
  rate?: string;
  years?: string;
  maxShare?: string;
  ltv?: string;
  owner?: string;
  /** Prices typed per place and kind of home. */
  prices: Record<string, string>;
  /** Purchase costs typed over our figure, by row. */
  costs: Partial<Record<'duty' | 'notary' | 'deed', string>>;
}

export const freshBuy = (data: CountryData): BuyInputs => ({
  typeId: data.buy?.types[0]?.id ?? '', onlyHome: true, prices: {}, costs: {},
});

/** Our figures, used where the user typed nothing. */
export const BUY_DEFAULTS = { years: 25, maxShare: 33, ltvOnly: 90, ltvOther: 80, owner: 115 };

const priceKey = (region: Region, city: City, typeId: string) => `${region.id}/${city.id}@${typeId}`;

export function assumptions(data: CountryData, b: BuyInputs, region: Region, city: City): BuyAssumptions {
  return {
    region: beRegionOf(city.nis, region.id),
    onlyHome: b.onlyHome,
    rate: b.rate !== undefined ? num(b.rate) : data.buy?.rate.value ?? 0,
    years: b.years !== undefined ? num(b.years) : BUY_DEFAULTS.years,
    maxShare: (b.maxShare !== undefined ? num(b.maxShare) : BUY_DEFAULTS.maxShare) / 100,
    maxLtv: (b.ltv !== undefined ? num(b.ltv) : b.onlyHome ? BUY_DEFAULTS.ltvOnly : BUY_DEFAULTS.ltvOther) / 100,
  };
}

export interface BuyPlace {
  city: City;
  /** Price used: typed, else the median for the kind of home. */
  price: number;
  priceTag: RowTag;
  result: BuyResult;
  /** Highest price within reach. */
  max: number;
  owner: number;
  living: number;
  /** Money in minus payment, owner costs and other living costs. */
  left: number;
  verdict: Verdict;
}

interface Ctx {
  data: CountryData;
  region: Region;
  b: BuyInputs;
  salary: number;
  income: number;
  savings: number;
  living: (city: City) => number;
}

export function evaluateBuy({ data, region, b, salary, income, savings, living }: Ctx, city: City): BuyPlace {
  const a = assumptions(data, b, region, city);
  const typed = b.prices[priceKey(region, city, b.typeId)];
  const sale = city.buy?.[b.typeId];
  const price = typed !== undefined ? num(typed) : sale?.price ?? 0;
  const priceTag: RowTag = typed !== undefined ? 'yours' : sale?.estimated ? 'estimate' : 'official';
  let result = buyAt(price, salary, savings, a);
  // Costs the user typed over ours replace them in the cash needed.
  const typedCosts = (['duty', 'notary', 'deed'] as const).filter((k) => b.costs[k] !== undefined);
  if (typedCosts.length) {
    const r = { ...result };
    for (const k of typedCosts) r[k] = num(b.costs[k]);
    r.extra = r.duty + r.notary + r.deed;
    r.cash = r.downPayment + r.extra;
    r.savingsLeft = savings - r.cash;
    r.ok = price > 0 && savings >= r.cash;
    result = r;
  }
  const owner = b.owner !== undefined ? num(b.owner) : BUY_DEFAULTS.owner;
  const liv = living(city);
  const left = income - result.payment - owner - liv;
  const v: Verdict = result.ok ? verdict(left, income) : 'notYet';
  return { city, price, priceTag, result, max: maxPrice(salary, savings, a), owner, living: liv, left, verdict: v };
}

interface FormProps { data: CountryData; region: Region; focus?: City; b: BuyInputs; set: (b: BuyInputs) => void; lang: Lang; symbol: string; money: (n: number) => string }

/** Step 3 of the form: kind of home, price, and the bank's rules. */
export function BuyForm({ data, region, focus, b, set, lang, symbol, money }: FormProps) {
  const t = dict[lang].buy;
  const tags = dict[lang].tags;
  const buy = data.buy!;
  const sale = focus?.buy?.[b.typeId];
  const key = focus ? priceKey(region, focus, b.typeId) : '';
  const typed = focus ? b.prices[key] : undefined;
  const shownPrice = typed ?? String(sale?.price ?? '');
  const field = (name: 'rate' | 'years' | 'maxShare' | 'ltv' | 'owner', label: string, ours: number, tag: RowTag, note: string, unit?: string) => {
    const value = b[name];
    return (
      <div className="buy-field">
        <label>
          <span className="lbl">{label} <Tag tag={value !== undefined ? 'yours' : tag} text={tags[value !== undefined ? 'yours' : tag]} /></span>
          <span className={unit ? 'money-in' : ''} style={unit ? symbolSpace(unit) : undefined}>
            {unit && <span aria-hidden="true">{unit}</span>}
            <input className="in num" type="number" inputMode="decimal" min="0" step="any" value={value ?? String(ours)}
              onChange={(e) => set({ ...b, [name]: e.target.value })} />
          </span>
        </label>
        <span className="muted small">{note}
          {value !== undefined && <button type="button" className="lnk" onClick={() => set({ ...b, [name]: undefined })}>{dict[lang].reset}</button>}
        </span>
      </div>
    );
  };
  const period = new Date(`${buy.rate.period}-01`).toLocaleDateString(lang === 'nl' ? 'nl-BE' : 'en-GB', { month: 'long', year: 'numeric' });

  return (
    <section className="stack">
      <h2 className="step"><span className="step-no">4</span>{t.step}</h2>
      <fieldset className="plain">
        <legend className="lbl">{t.type}</legend>
        <div className="tiles-pick">
          {buy.types.map((h) => (
            <label key={h.id} className={`pick ${h.id === b.typeId ? 'on' : ''}`}>
              <input type="radio" name="buytype" className="sr" checked={h.id === b.typeId} onChange={() => set({ ...b, typeId: h.id })} />
              <Icon name={homeIcon(h.id)} size={24} />
              <span>{h.name[lang]}</span>
            </label>
          ))}
        </div>
      </fieldset>
      {focus && (
        <div>
          <label>
            <span className="lbl">{t.price} · {focus.name}</span>
            <span className={`money-in big ${typed !== undefined ? 'edited' : ''}`} style={symbolSpace(symbol)}>
              <span aria-hidden="true">{symbol}</span>
              <input className="in num" type="number" inputMode="decimal" min="0" step="1000" value={shownPrice}
                onChange={(e) => set({ ...b, prices: { ...b.prices, [key]: e.target.value } })} />
            </span>
          </label>
          <span className="muted small">
            {sale ? (sale.estimated ? t.priceArea(money(sale.price), buy.year) : t.priceHint(money(sale.price), buy.year, sale.sales)) : t.priceNone}
            {typed !== undefined && sale && (
              <button type="button" className="lnk" onClick={() => { const { [key]: _d, ...rest } = b.prices; set({ ...b, prices: rest }); }}>{t.usePrice}</button>
            )}
          </span>
        </div>
      )}
      <label className="share-agree">
        <input type="checkbox" checked={b.onlyHome} onChange={(e) => set({ ...b, onlyHome: e.target.checked })} />
        <span><strong>{t.onlyHome}</strong><br /><span className="muted small">{t.onlyHomeHint}</span></span>
      </label>
      <details className="buy-rules">
        <summary>{t.rules}</summary>
        <p className="muted small">{t.rulesHint}</p>
        {field('rate', t.rate, buy.rate.value, 'official', t.rateNote(period))}
        {field('years', t.years, BUY_DEFAULTS.years, 'estimate', '')}
        {field('maxShare', t.maxShare, BUY_DEFAULTS.maxShare, 'estimate', t.maxShareNote)}
        {field('ltv', t.ltv, b.onlyHome ? BUY_DEFAULTS.ltvOnly : BUY_DEFAULTS.ltvOther, 'estimate', t.ltvNote)}
        {field('owner', t.owner, BUY_DEFAULTS.owner, 'estimate', t.ownerNote, symbol)}
      </details>
      <p className="muted small">{t.partner}</p>
    </section>
  );
}

interface ResultsProps {
  ctx: Ctx;
  places: BuyPlace[];
  focus: BuyPlace;
  rent: (city: City) => number;
  set: (b: BuyInputs) => void;
  setFocus: (id: string) => void;
  lang: Lang;
  symbol: string;
  money: (n: number) => string;
}

// Housing stays blue and bills stay green-blue, as in the renting view.
const COLORS = { payment: ROW_COLORS.rent, owner: ROW_COLORS.util, living: LIVING_COLOR, left: LEFT_COLOR };

export function BuyResults({ ctx, places, focus: f, rent, set: ctxSet, setFocus, lang, symbol, money }: ResultsProps) {
  const T = dict[lang];
  const t = T.buy;
  const { b, region, data, savings, income } = ctx;
  const r = f.result;
  const a = assumptions(data, b, region, f.city);
  const years = a.years;
  const typeName = data.buy!.types.find((x) => x.id === b.typeId)?.name[lang] ?? '';
  const rentHere = rent(f.city);
  const pct = (x: number) => `${Math.round(x * 1000) / 10}%`.replace('.', lang === 'nl' ? ',' : '.');

  const base = Math.max(income, r.payment + f.owner + f.living) || 1;
  const segments = [
    { key: 'payment', label: t.monthPayment, color: COLORS.payment, value: r.payment, share: r.payment / base },
    { key: 'owner', label: t.monthOwner, color: COLORS.owner, value: f.owner, share: f.owner / base },
    { key: 'living', label: t.monthLiving, color: COLORS.living, value: f.living, share: f.living / base },
  ];
  if (f.left > 0) segments.push({ key: 'left', label: T.leftOver, color: COLORS.left, value: f.left, share: f.left / base });

  const reasons: string[] = [];
  if (r.price > 0 && !r.ok) reasons.push(t.shortCash(money(r.cash - savings)));
  if (r.price > 0 && !r.ok && r.limitedBy === 'income') reasons.push(t.shortLoan);

  const duty = dutyText();
  const costRow = (k: 'duty' | 'notary' | 'deed', note: string, tag: RowTag) => {
    const typed = b.costs[k];
    const shown = typed ?? String(Math.round(r[k]));
    const label = t.rows[k][0];
    return (
      <div key={k} className="row">
        <span className="cbar" style={{ background: ONCE_COLORS[k] }} />
        <div><div className="row-name">{label}</div><div className="muted small">{note}</div></div>
        <Tag tag={typed !== undefined ? 'yours' : tag} text={T.tags[typed !== undefined ? 'yours' : tag]} />
        <div className={`money-in ${typed !== undefined ? 'edited' : ''}`} style={symbolSpace(symbol)}>
          <span aria-hidden="true">{symbol}</span>
          <input className="in num" type="number" inputMode="decimal" min="0" value={shown} aria-label={label}
            onChange={(e) => ctxSet({ ...b, costs: { ...b.costs, [k]: e.target.value } })} />
        </div>
        <span>{typed !== undefined && (
          <button type="button" className="lnk" aria-label={T.resetLabel(label)} onClick={() => { const { [k]: _d, ...rest } = b.costs; ctxSet({ ...b, costs: rest }); }}>{T.reset}</button>
        )}</span>
      </div>
    );
  };
  const line = (k: BuyRow, value: string, strong = false, cls = '') => (
    <div key={k} className={`buy-line ${strong ? 'strong' : ''} ${cls}`}><span>{t.rows[k][0]}</span><span className="num">{value}</span></div>
  );

  const tips: string[] = [];
  if (r.price > 0 && !r.ok && r.cash > savings) tips.push(t.tipMore(money(r.cash - savings)));
  const cheaper = places.filter((p) => p.city.id !== f.city.id && p.price > 0 && p.price < f.price).sort((x, y) => x.price - y.price)[0];
  if (cheaper && f.verdict === 'notYet') tips.push(t.tipCheaper(cheaper.city.name, money(cheaper.price)));
  tips.push(t.tipFirst);

  return (
    <>
      <div className="card hero">
        <div className="ctx">
          <Icon name="pin" size={18} />
          <span>{f.city.name}</span><span className="sep" aria-hidden="true">•</span><span>{typeName}</span>
        </div>
        <div className="hero-lead">{f.max > 0 ? t.upTo(f.city.name) : t.cannot(f.city.name)}</div>
        <div className="hero-line">
          <span className="hero-num num">{money(f.max)}</span>
          <span className="hero-per">{t.upToSub}</span>
        </div>
        <Status v={f.verdict} label={t.verdict[f.verdict]} text={[t.verdictText[f.verdict], ...reasons].join(' ')} />

        {renderChart()}

        <div className="sec-h">
          <h2 className="h3">{T.v2.whereGoes(money(income))}</h2>
          <span className="meta">{t.monthTitle}</span>
        </div>
        <div className="bar" role="img" aria-label={segments.map((s) => `${s.label} ${Math.round(s.share * 100)}%`).join(', ')}>
          {segments.map((s) => <div key={s.key} className={s.key === 'left' ? 'left' : ''} style={{ width: `${Math.max(0, s.share) * 100}%`, background: s.color }} />)}
        </div>
        <ul className="legend">
          {segments.map((s) => (
            <li key={s.key} className={s.key === 'left' ? 'left' : ''}>
              <i style={{ background: s.color }} />
              <span><span className="lg-name">{s.label}</span><span className="lg-val num">{money(s.value)}<small>{Math.round(s.share * 100)}%</small></span></span>
            </li>
          ))}
        </ul>
        <div className="tiles">
          <div className="tile"><div className="tile-lbl">{t.cashNeeded}</div><div className="tile-num num">{money(r.cash)}</div><div className={`tile-sub ${r.ok ? 'ok' : 'warn'}`}><Icon name={r.ok ? 'checkCircle' : 'warn'} size={16} />{t.youHave(money(savings))}</div></div>
          <div className="tile"><div className="tile-lbl">{t.loan}</div><div className="tile-num num">{money(r.loan)}</div><div className="tile-sub">{r.limitedBy === 'income' ? t.loanByIncome : t.loanByLtv(Math.round(a.maxLtv * 100))}</div></div>
          <div className="tile"><div className="tile-lbl">{t.payment}</div><div className="tile-num num">{money(r.payment)}</div><div className="tile-sub">{t.years2(years)} · {t.rentHere(money(rentHere))}</div></div>
        </div>
      </div>

      <div className="card costs">
        <h2 className="h3">{t.breakdownTitle(f.city.name, money(r.price))}</h2>
        <p className="muted hint">{t.breakdownHint} {t.note}</p>
        <div className="row">
          <span className="cbar" style={{ background: ONCE_COLORS.price }} />
          <div><div className="row-name">{t.rows.price[0]}</div><div className="muted small">{priceNote()}</div></div>
          <Tag tag={f.priceTag} text={T.tags[f.priceTag]} />
          <div className="money-in num strong buy-static">{money(r.price)}</div>
          <span />
        </div>
        {costRow('duty', duty, 'official')}
        {costRow('notary', t.rows.notary[1], 'estimate')}
        {costRow('deed', t.rows.deed[1], 'estimate')}
        <div className="buy-sum">
          {line('total', money(r.price + r.extra), true)}
          {line('loan', `− ${money(r.loan)}`)}
          {line('cash', money(r.cash), true)}
          {line('savings', money(savings))}
          <div className={`buy-line strong ${r.savingsLeft >= 0 ? 'v-text-comfortable' : 'v-text-notYet'}`}>
            <span>{r.savingsLeft >= 0 ? t.left : t.short}</span><span className="num">{money(Math.abs(r.savingsLeft))}</span>
          </div>
        </div>
      </div>

      <div className="card costs">
        <h2 className="h3">{t.monthTitle}</h2>
        <p className="muted hint">{t.vsRent(money(r.payment), money(rentHere), f.city.name)}</p>
        <div className="buy-sum">
          <div className="buy-line"><span>{t.monthPayment} <span className="muted small">({pct(a.rate / 100)}, {t.years2(years)})</span></span><span className="num">{money(r.payment)}</span></div>
          <div className="buy-line"><span>{t.monthOwner}</span><span className="num">{money(f.owner)}</span></div>
          <div className="buy-line"><span>{t.monthLiving} <span className="muted small">({t.monthLivingNote})</span></span><span className="num">{money(f.living)}</span></div>
          <div className="buy-line strong"><span>{t.monthTotal}</span><span className="num">{money(r.payment + f.owner + f.living)}</span></div>
          <div className={`buy-line strong ${f.left >= 0 ? 'v-text-comfortable' : 'v-text-notYet'}`}><span>{f.left >= 0 ? t.monthLeft : t.monthShort}</span><span className="num">{money(Math.abs(f.left))}</span></div>
        </div>
      </div>

      <div className="tips">
        <h2 className="h3"><Icon name="bulb" />{T.tipsTitle}</h2>
        {tips.map((tip) => <p key={tip}>{tip}</p>)}
      </div>
    </>
  );

  /** Each chosen place on one price scale: the middle half of sales, the
   *  typical price, and the most you could pay there. Click a row to see it. */
  function renderChart() {
    const rows = places.map((p) => ({ p, sale: p.city.buy?.[b.typeId] }));
    const top = Math.max(1, ...rows.flatMap(({ p, sale }) => [p.price, p.max, sale?.range?.[1] ?? 0]));
    const step = niceStep(top / 4);
    const end = Math.ceil((top * 1.08) / step) * step;
    const x = (v: number) => `${Math.max(0, Math.min(100, (v / end) * 100))}%`;
    const ticks: number[] = [];
    for (let v = 0; v <= end; v += step) ticks.push(v);
    const short = (v: number) => (v >= 1_000_000 ? `${Math.round(v / 100_000) / 10}M` : v >= 1000 ? `${Math.round(v / 1000)}k` : String(v));
    return (
      <div className="pchart">
        <div className="sec-h">
          <h2 className="h3">{T.v2.priceChart}</h2>
        </div>
        <p className="muted hint">{T.v2.priceChartHint}</p>
        <div className="prows" role="radiogroup" aria-label={t.compareTitle}>
          {rows.map(({ p, sale }) => (
            <label key={p.city.id} className={`prow ${p.city.id === f.city.id ? 'on' : ''}`}>
              <input type="radio" name="focus" className="sr" checked={p.city.id === f.city.id} onChange={() => setFocus(p.city.id)} />
              <span className="prow-name"><strong>{p.city.name}</strong><small className={`v-num-${p.verdict}`}>{t.verdict[p.verdict]}</small></span>
              <span className="ptrack" aria-label={`${p.city.name}: ${money(p.price)}, ${T.v2.yourMax(money(p.max))}`}>
                <span className="pzone" style={{ width: x(p.max) }} />
                {sale?.range && <span className="prange" style={{ left: x(sale.range[0]), width: `calc(${x(sale.range[1])} - ${x(sale.range[0])})` }} />}
                {p.price > 0 && <span className="pmed" style={{ left: x(p.price) }} />}
                <span className="pmax" style={{ left: x(p.max) }} />
              </span>
              <span className="prow-val num">{p.price > 0 ? money(p.price) : '–'}<small>{T.v2.yourMax(money(p.max))}</small></span>
            </label>
          ))}
        </div>
        <div className="paxis" aria-hidden="true">
          <span />
          <span className="ticks">{ticks.map((v) => <span key={v} style={{ left: x(v) }}>{short(v)}</span>)}</span>
          <span />
        </div>
      </div>
    );
  }

  function priceNote() {
    const sale = f.city.buy?.[b.typeId];
    if (f.priceTag === 'yours' || !sale) return typeName;
    const parts = [typeName, sale.estimated ? t.priceArea(money(sale.price), data.buy!.year) : t.priceHint(money(sale.price), data.buy!.year, sale.sales)];
    if (sale.range) parts.push(t.priceRange(money(sale.range[0]), money(sale.range[1])));
    return parts.join(' · ');
  }

  function dutyText() {
    const [own, other] = t.dutyNote[a.region];
    if (b.onlyHome) {
      if (a.region === 'brussels' && r.price > 600_000) return `${t.dutyNote.brussels[1]} (> € 600.000)`;
      return own;
    }
    return other;
  }
}

/** A round step (1, 2 or 5 times a power of ten) near the given size. */
function niceStep(raw: number) {
  const p = 10 ** Math.floor(Math.log10(Math.max(raw, 1)));
  const m = raw / p;
  return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p;
}
