import type { AppData, Folder, Item, ItemType, Profile } from './types';
import { DEFAULT_GEN } from './generator';
import { nextRenewal, priceText } from './subscriptions';

export const uid = () => {
  const b = crypto.getRandomValues(new Uint8Array(10));
  return [...b].map((x) => x.toString(36).padStart(2, '0')).join('').slice(0, 16);
};

export const EMPTY_PROFILE: Profile = { fullName: '', nickname: '', email: '', phone: '', company: '', jobTitle: '', birthday: '', country: '', city: '', address: '', website: '' };

export function emptyData(name = ''): AppData {
  return {
    v: 1,
    items: [],
    folders: [],
    profile: { ...EMPTY_PROFILE, fullName: name },
    backup: { remindDays: 30, count: 0 },
    createdAt: Date.now(),
    settings: { vaultView: 'sections', currency: 'USD', autoLockMin: 1, clipboardClearSec: 30, theme: 'system', gen: { ...DEFAULT_GEN } },
    genHistory: [],
    breaches: {},
  };
}

// Folder colours: a dark-mode and a light-mode shade of each, readable on both backgrounds.
export const FOLDER_COLORS: Record<string, { dark: string; light: string; label: string }> = {
  blue: { dark: '#5B8CFF', light: '#2F55E0', label: 'Blue' },
  teal: { dark: '#2DD4BF', light: '#0D8074', label: 'Teal' },
  green: { dark: '#4ADE80', light: '#15803D', label: 'Green' },
  amber: { dark: '#FFB547', light: '#A35A00', label: 'Amber' },
  red: { dark: '#F87171', light: '#C52828', label: 'Red' },
  pink: { dark: '#F472B6', light: '#BE185D', label: 'Pink' },
  purple: { dark: '#A78BFA', light: '#6D28D9', label: 'Purple' },
  gray: { dark: '#98A2B8', light: '#5B6475', label: 'Gray' },
};
const COLOR_KEYS = Object.keys(FOLDER_COLORS);
export const folderColor = (c: string, dark: boolean) => (FOLDER_COLORS[c] ?? FOLDER_COLORS.blue)[dark ? 'dark' : 'light'];
export const nextColor = (folders: Folder[]) => COLOR_KEYS[folders.length % COLOR_KEYS.length];

export function newFolder(name: string, folders: Folder[], color?: string): Folder {
  return { id: uid(), name: name.trim(), color: color ?? nextColor(folders), createdAt: Date.now() };
}

/** Finds a folder by name (case-insensitive), creating it if needed. Returns the new list and the folder's id. */
export function ensureFolder(folders: Folder[], name: string): [Folder[], string] {
  const n = name.trim();
  const found = folders.find((f) => f.name.toLowerCase() === n.toLowerCase());
  if (found) return [folders, found.id];
  const f = newFolder(n, folders);
  return [[...folders, f], f.id];
}

/** Turns folder names on items (from imports or older versions) into real folders. */
export function attachFolders(folders: Folder[], items: Item[]): [Folder[], Item[]] {
  let fs = folders;
  const out = items.map((i) => {
    if (!i.folder) return i;
    const [next, id] = ensureFolder(fs, i.folder.replace(/\\/g, '/'));
    fs = next;
    const { folder: _drop, ...rest } = i;
    void _drop;
    return { ...rest, folderId: rest.folderId ?? id };
  });
  return [fs, out];
}

/** Fills in anything missing from older versions or imports, and upgrades the old folder format. */
export function normalize(d: Omit<Partial<AppData>, 'folders'> & { folders?: unknown[] }): AppData {
  const e = emptyData();
  // v0.1 stored folders as plain names and items as `folder: "Work"`.
  let folders: Folder[] = [];
  for (const f of Array.isArray(d.folders) ? d.folders : []) {
    if (typeof f === 'string') {
      if (f.trim() && !folders.some((x) => x.name.toLowerCase() === f.trim().toLowerCase())) folders.push(newFolder(f, folders));
    } else if (f && typeof f === 'object' && 'id' in f) folders.push({ ...(f as Folder), color: (f as Folder).color || nextColor(folders) });
  }
  const [fs, items] = attachFolders(folders, Array.isArray(d.items) ? d.items : []);
  folders = fs;
  // Sub-sections only go one level deep, under a section that exists.
  const tops = new Set(folders.filter((f) => !f.parentId).map((f) => f.id));
  folders = folders.map((f) => (f.parentId && !tops.has(f.parentId) ? { ...f, parentId: undefined } : f));
  const ids = new Set(folders.map((f) => f.id));
  const settings = { ...e.settings, ...(d.settings ?? {}), gen: { ...e.settings.gen, ...(d.settings?.gen ?? {}) } };
  const profile = { ...EMPTY_PROFILE, ...(d.profile ?? {}) };
  if (!profile.fullName && settings.name) profile.fullName = settings.name;
  delete settings.name;
  return {
    ...e,
    ...d,
    items: items.map((i) => (i.folderId && !ids.has(i.folderId) ? { ...i, folderId: undefined } : i)),
    folders,
    profile,
    backup: { ...e.backup, ...(d.backup ?? {}) },
    createdAt: d.createdAt ?? Math.min(e.createdAt, ...items.map((i) => i.createdAt).filter(Number.isFinite)),
    settings,
    genHistory: Array.isArray(d.genHistory) ? d.genHistory : [],
    breaches: d.breaches ?? {},
  } as AppData;
}

// ---------- archive ----------

export const folderOf = (d: Pick<AppData, 'folders'>, i: Pick<Item, 'folderId'>) => (i.folderId ? d.folders.find((f) => f.id === i.folderId) : undefined);

/** Archived items, and everything inside an archived folder, are hidden from the vault and the security check. */
export const isArchived = (d: Pick<AppData, 'folders'>, i: Item) => {
  if (i.archived) return true;
  const f = folderOf(d, i);
  return !!f && (!!f.archived || !!(f.parentId && d.folders.find((p) => p.id === f.parentId)?.archived));
};
export const activeItems = (d: Pick<AppData, 'folders' | 'items'>) => d.items.filter((i) => !isArchived(d, i));

export function firstName(p: Profile) {
  return (p.nickname || p.fullName).trim().split(/\s+/)[0] ?? '';
}
export function initials(p: Profile) {
  const parts = (p.fullName || p.nickname || '').trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase() || '?';
}

export const TYPE_LABEL: Record<ItemType, string> = {
  login: 'Login',
  subscription: 'Subscription',
  card: 'Payment card',
  note: 'Secure note',
  wifi: 'Wi-Fi',
  identity: 'Identity',
};
export const TYPE_PLURAL: Record<ItemType, string> = {
  login: 'Logins',
  subscription: 'Subscriptions',
  card: 'Cards',
  note: 'Notes',
  wifi: 'Wi-Fi',
  identity: 'Identities',
};

// Pleasant tile colours (background, foreground), picked from the title so they stay stable.
const TILES: [string, string][] = [
  ['#24304D', '#8FB0FF'],
  ['#3A2440', '#E9A8F5'],
  ['#3D2A16', '#FFC27A'],
  ['#16343A', '#7DD3E0'],
  ['#2E2A45', '#C4B5FD'],
  ['#17352B', '#6EE7B7'],
  ['#3A1F2A', '#FDA4C4'],
  ['#2B3318', '#C8E27A'],
];
const TILES_LIGHT: [string, string][] = [
  ['#E4EBFF', '#2F4AC0'],
  ['#F6E5FA', '#8A2BA3'],
  ['#FFF0DC', '#9A4D00'],
  ['#DDF4F7', '#0B6B7A'],
  ['#ECE8FF', '#5B3FC4'],
  ['#DDF5EA', '#0B6B47'],
  ['#FDE6EE', '#A1255A'],
  ['#EEF6D9', '#4C6410'],
];
export function tileColors(seed: string, dark: boolean): [string, string] {
  let h = 0;
  for (const c of seed.toLowerCase()) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const set = dark ? TILES : TILES_LIGHT;
  return set[h % set.length];
}

export function subtitle(i: Item) {
  switch (i.type) {
    case 'subscription': {
      if (i.subStatus === 'cancelled') return 'Cancelled';
      if (i.subStatus === 'paused') return 'Paused';
      const d = nextRenewal(i);
      return [i.amount != null ? priceText(i) : i.plan || 'Subscription', d ? `renews ${d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}` : ''].filter(Boolean).join(' · ');
    }
    case 'login':
      return i.username || i.urls?.[0] || 'Login';
    case 'card':
      return i.cardNumber ? `•••• ${i.cardNumber.replace(/\D/g, '').slice(-4)}${i.expiry ? ' · exp ' + i.expiry : ''}` : 'Payment card';
    case 'wifi':
      return i.ssid ? `Network: ${i.ssid}` : 'Wi-Fi';
    case 'identity':
      return i.fullName || i.email || 'Identity';
    default:
      return (i.notes ?? '').split('\n')[0].slice(0, 60) || 'Secure note';
  }
}

export function matches(i: Item, q: string, folderName?: string) {
  if (!q) return true;
  const s = q.toLowerCase();
  return [i.title, i.username, folderName, i.notes, i.ssid, i.fullName, i.email, i.cardholder, ...(i.urls ?? [])].some((v) => v && v.toLowerCase().includes(s));
}

export function ago(t?: number) {
  if (!t) return 'never';
  const s = (Date.now() - t) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 86400 * 30) return `${Math.floor(s / 86400)} days ago`;
  return new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

export const fmtDate = (t: number) => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

/** Card brand from the number prefix. */
export function cardBrand(n?: string) {
  const d = (n ?? '').replace(/\D/g, '');
  if (/^4/.test(d)) return 'Visa';
  if (/^(5[1-5]|2[2-7])/.test(d)) return 'Mastercard';
  if (/^3[47]/.test(d)) return 'Amex';
  if (/^62/.test(d)) return 'UnionPay';
  if (/^6/.test(d)) return 'Discover';
  return 'Card';
}

export const groupCard = (n: string) => n.replace(/\D/g, '').replace(/(.{4})/g, '$1 ').trim();

/** Normalises what someone typed as a website into an openable link. */
export const toUrl = (u: string) => (/^[a-z]+:\/\//i.test(u) ? u : 'https://' + u);
