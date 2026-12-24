// Shared bits of the v2 layout: the colour of each kind of cost and a small
// set of line icons.
import type { RowKey, RowTag, Verdict } from './calc';

/** One colour per kind of cost, used in the bar, the legend and the cost list.
 *  The values live in styles.css (--c-*), with their own steps for dark mode;
 *  both sets were checked in ROW_ORDER for colour-blind separation between
 *  neighbours. Green is kept for "left over" only. */
export const ROW_COLORS: Record<RowKey, string> = {
  rent: 'var(--c-rent)',
  util: 'var(--c-util)',
  energy: 'var(--c-energy)',
  internet: 'var(--c-internet)',
  mobile: 'var(--c-mobile)',
  food: 'var(--c-food)',
  transport: 'var(--c-transport)',
  other: 'var(--c-other)',
};
export const LEFT_COLOR = 'var(--c-left)';
/** "Other living costs" in the buy view: several kinds of cost added up. */
export const LIVING_COLOR = 'var(--c-other)';
/** Costs paid once when buying: shades of one slate, strongest first. */
export const ONCE_COLORS = { price: 'var(--once-1)', duty: 'var(--once-2)', notary: 'var(--once-3)', deed: 'var(--once-4)' };

const PATHS = {
  check: 'M5 12l5 5 9-10',
  checkCircle: 'M12 3a9 9 0 100 18 9 9 0 000-18zM8 12.5l3 3 5-6',
  warn: 'M12 3.5l9.5 16.5h-19zM12 10v4.5M12 17.5v.01',
  xCircle: 'M12 3a9 9 0 100 18 9 9 0 000-18zM9 9l6 6M15 9l-6 6',
  x: 'M6 6l12 12M18 6L6 18',
  right: 'M9 6l6 6-6 6',
  left: 'M15 6l-6 6 6 6',
  pencil: 'M4 20h4L19 9l-4-4L4 16zM14 6l4 4',
  users: 'M9 4.5a3.5 3.5 0 110 7 3.5 3.5 0 010-7zM2.5 20c.6-3.6 3.3-5.5 6.5-5.5s5.9 1.9 6.5 5.5M16 4.6a3.5 3.5 0 010 6.8M18 14.8c2 .7 3.2 2.5 3.5 5.2',
  approx: 'M4 9c2-2 4-2 6 0s4 2 6 0 2-2 4 0M4 15c2-2 4-2 6 0s4 2 6 0 2-2 4 0',
  calendar: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
  gift: 'M4 10h16v10H4zM3 7h18v3H3zM12 7v13M12 7c-1-3-5-3-5-1s5 1 5 1zM12 7c1-3 5-3 5-1s-5 1-5 1z',
  pin: 'M12 21s-7-6.2-7-11.5a7 7 0 0114 0C19 14.8 12 21 12 21zM12 7a2.5 2.5 0 100 5 2.5 2.5 0 000-5z',
  sun: 'M12 8a4 4 0 100 8 4 4 0 000-8zM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',
  moon: 'M20 14.5A8 8 0 019.5 4 8 8 0 1020 14.5z',
  bulb: 'M9 18h6M10 21h4M12 3a6 6 0 00-3.5 10.9c.6.5 1 1.2 1 2V16h5v-.1c0-.8.4-1.5 1-2A6 6 0 0012 3z',
  coffee: 'M4 9h13v5a5 5 0 01-5 5H9a5 5 0 01-5-5zM17 11h1.5a2.5 2.5 0 010 5H17M8 3.5V6M12 3.5V6',
  house: 'M3 11l9-7 9 7M5 10v10h14V10M10 20v-5h4v5',
  houses: 'M2 11l6-5 6 5M10 11l6-5 6 5M4 10v10h16V10',
  flat: 'M3 3h18v18H3zM12 3v10M3 13h18M15 8h2',
  studio: 'M4 3h16v18H4zM4 12h16M9 7h2',
  room: 'M3 11h18v6H3zM3 17v3M21 17v3M5 11V7a1 1 0 011-1h5a1 1 0 011 1v4',
  bed: 'M3 18V8M3 14h18v4M21 18v-4a3 3 0 00-3-3h-7v3M6.5 10.5a1.5 1.5 0 100 .01',
  tower: 'M6 21V3h12v18M3 21h18M9 7h2M13 7h2M9 11h2M13 11h2M9 15h2M13 15h2',
  grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 20, className }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg className={`ic ${className ?? ''}`} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d={PATHS[name]} />
    </svg>
  );
}

/** A picture for each kind of home, guessed from its id. */
export function homeIcon(id: string): IconName {
  if (/house/.test(id)) return /2|3|4/.test(id) && !/^house$/.test(id) ? 'houses' : 'house';
  if (/kot|room|goshiwon|bedspace|oneroom/.test(id)) return id === 'oneroom' ? 'studio' : 'bed';
  if (/studio/.test(id)) return 'studio';
  if (/officetel|apartment|condo|villa/.test(id)) return 'tower';
  if (/any|small/.test(id)) return 'grid';
  return 'flat';
}

const TAG_ICONS: Record<RowTag, IconName> = {
  official: 'checkCircle', yearly: 'calendar', listings: 'flat', estimate: 'approx', shared: 'users', yours: 'pencil', covered: 'gift',
};

/** Where a figure comes from: always an icon and words, never colour alone. */
export function Tag({ tag, text }: { tag: RowTag; text: string }) {
  return <span className={`tag tag-${tag}`}><Icon name={TAG_ICONS[tag]} size={16} />{text}</span>;
}

const VERDICT_ICONS: Record<Verdict, IconName> = { comfortable: 'checkCircle', tight: 'warn', notYet: 'xCircle' };

/** The verdict in words with an icon, on a soft background of its status colour. */
export function Status({ v, label, text }: { v: Verdict; label: string; text?: string }) {
  return (
    <p className={`status s-${v}`}>
      <Icon name={VERDICT_ICONS[v]} />
      <span><strong>{label}</strong>{text && <> · <span className="status-text">{text}</span></>}</span>
    </p>
  );
}

/** Room for the currency sign inside an amount field: "€" needs less than
 *  "RON" or "CA$", so the typed number never runs into it. */
export function symbolSpace(symbol: string) {
  return { '--sym': [...symbol].length } as React.CSSProperties;
}
