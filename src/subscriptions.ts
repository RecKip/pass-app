// Subscriptions: next renewal, costs per month / year, reminders.
import type { AppData, Cycle, Item } from './types';
import { activeItems } from './utils';

export const CYCLES: { value: Cycle; label: string; per: string; months: number }[] = [
  { value: 'weekly', label: 'Weekly', per: 'week', months: 12 / 52 },
  { value: 'monthly', label: 'Monthly', per: 'month', months: 1 },
  { value: 'quarterly', label: 'Every 3 months', per: '3 months', months: 3 },
  { value: 'yearly', label: 'Yearly', per: 'year', months: 12 },
];
export const CURRENCIES = ['USD', 'PKR', 'EUR', 'GBP', 'AED', 'SAR', 'CAD', 'AUD', 'INR'];
export const STATUS_LABEL = { active: 'Active', trial: 'Free trial', paused: 'Paused', cancelled: 'Cancelled' } as const;

const DAY = 86_400_000;
/** Local-date helpers (no time zones in yyyy-mm-dd). */
export const parseDay = (s?: string) => {
  const m = s && /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null;
};
export const toDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const startOfDay = (t: number) => {
  const d = new Date(t);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
};

export function addCycle(d: Date, c: Cycle, times = 1): Date {
  if (c === 'weekly') return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7 * times);
  const months = (c === 'monthly' ? 1 : c === 'quarterly' ? 3 : 12) * times;
  // Keep the day of month, but clamp (31 Jan + 1 month = 28/29 Feb).
  const target = new Date(d.getFullYear(), d.getMonth() + months, 1);
  const last = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  return new Date(target.getFullYear(), target.getMonth(), Math.min(d.getDate(), last));
}

const isLive = (i: Item) => i.subStatus !== 'cancelled' && i.subStatus !== 'paused';

/** The next renewal on or after today, rolling a past date forward by whole cycles. */
export function nextRenewal(i: Item, now = Date.now()): Date | null {
  const base = parseDay(i.nextRenewal);
  if (!base) return null;
  if (!isLive(i) || !i.cycle) return base;
  const today = startOfDay(now);
  if (base >= today) return base;
  let n = 1;
  let d = addCycle(base, i.cycle, n);
  while (d < today && n < 2000) d = addCycle(base, i.cycle, ++n);
  return d;
}

export const daysUntil = (d: Date, now = Date.now()) => Math.round((d.getTime() - startOfDay(now).getTime()) / DAY);

export function whenText(days: number) {
  if (days < 0) return `${-days} day${days === -1 ? '' : 's'} ago`;
  if (days === 0) return 'today';
  if (days === 1) return 'tomorrow';
  if (days < 7) return `in ${days} days`;
  if (days < 14) return 'in a week';
  return `in ${Math.round(days / 7)} weeks`;
}

export const monthly = (i: Item) => ((i.amount ?? 0) / (CYCLES.find((c) => c.value === (i.cycle ?? 'monthly'))!.months));

export function money(amount: number, currency = 'USD') {
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency, maximumFractionDigits: amount % 1 === 0 ? 0 : 2 }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(2)}`;
  }
}

export const priceText = (i: Item) => (i.amount != null ? `${money(i.amount, i.currency)} / ${CYCLES.find((c) => c.value === (i.cycle ?? 'monthly'))!.per}` : 'No price set');

export const subscriptions = (d: AppData) => activeItems(d).filter((i) => i.type === 'subscription');

/** Spend per currency for subscriptions that are running (active, or a trial with a price). */
export function totals(d: AppData) {
  const out = new Map<string, { monthly: number; yearly: number; count: number }>();
  for (const i of subscriptions(d)) {
    if (!isLive(i) || !i.amount) continue;
    const cur = i.currency || d.settings.currency || 'USD';
    const t = out.get(cur) ?? { monthly: 0, yearly: 0, count: 0 };
    t.monthly += monthly(i);
    t.yearly += monthly(i) * 12;
    t.count++;
    out.set(cur, t);
  }
  // Your usual currency first, then the one with the most subscriptions.
  const home = d.settings.currency || 'USD';
  return [...out.entries()].sort((a, b) => (a[0] === home ? -1 : b[0] === home ? 1 : b[1].count - a[1].count));
}

/** Running subscriptions renewing within `days`, soonest first. */
export function upcoming(d: AppData, days = 30, now = Date.now()) {
  return subscriptions(d)
    .filter(isLive)
    .map((i) => ({ item: i, date: nextRenewal(i, now)! }))
    .filter((x) => x.date && daysUntil(x.date, now) <= days)
    .sort((a, b) => a.date.getTime() - b.date.getTime());
}

/** Renewals inside their own reminder window (default 3 days), for the vault banner. */
export const dueReminders = (d: AppData, now = Date.now()) => upcoming(d, 60, now).filter((x) => (x.item.remindDays ?? 3) > 0 && daysUntil(x.date, now) <= (x.item.remindDays ?? 3));
