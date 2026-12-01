export type ItemType = 'login' | 'card' | 'note' | 'wifi' | 'identity' | 'subscription';

export type Cycle = 'weekly' | 'monthly' | 'quarterly' | 'yearly';
export type SubStatus = 'active' | 'trial' | 'paused' | 'cancelled';

export interface HistoryEntry {
  password: string;
  changedAt: number;
}

export interface CustomField {
  id: string;
  label: string;
  value: string;
  secret: boolean;
}

export interface Item {
  id: string;
  type: ItemType;
  title: string;
  folderId?: string;
  /** Only used while importing (a folder name from the file); turned into folderId on import. */
  folder?: string;
  favorite?: boolean;
  archived?: boolean;
  archivedAt?: number;
  notes?: string;
  // login
  username?: string;
  password?: string;
  urls?: string[];
  totp?: string; // base32 secret or otpauth:// URI
  // card
  cardholder?: string;
  cardNumber?: string;
  expiry?: string; // MM/YY
  cvv?: string;
  cardPin?: string;
  // subscription (also uses username / password / urls for its login)
  plan?: string;
  amount?: number;
  currency?: string; // ISO code, e.g. USD, PKR
  cycle?: Cycle;
  nextRenewal?: string; // yyyy-mm-dd; rolls forward automatically
  startDate?: string; // yyyy-mm-dd
  subStatus?: SubStatus;
  autoRenew?: boolean;
  remindDays?: number; // days before renewal to show a reminder; 0 = none
  cardId?: string; // the payment card item that pays for it
  cancelledAt?: number;
  // wifi
  ssid?: string;
  wifiSecurity?: string;
  // identity
  fullName?: string;
  email?: string;
  phone?: string;
  address?: string;
  fields?: CustomField[];
  history?: HistoryEntry[];
  createdAt: number;
  updatedAt: number;
  usedAt?: number;
  passwordChangedAt?: number;
}

/** Shown in the app as a "section" (Personal, Banks, Work, Clients…). */
export interface Folder {
  id: string;
  name: string;
  color: string; // one of FOLDER_COLORS
  icon?: string; // one of SECTION_ICONS
  parentId?: string; // set for a sub-section (one level deep)
  hidden?: boolean; // left out of browsing, still found by search and checked by Security
  collapsed?: boolean; // remembered open / closed state in the vault
  archived?: boolean;
  archivedAt?: number;
  createdAt: number;
}

export interface Profile {
  fullName: string;
  nickname: string; // used in greetings
  email: string;
  phone: string;
  company: string;
  jobTitle: string;
  birthday: string; // yyyy-mm-dd
  country: string;
  city: string;
  address: string;
  website: string;
  photo?: string; // small JPEG data URL, stored encrypted inside the vault
}

export interface BackupInfo {
  lastAt?: number;
  remindDays: number; // 0 = never remind
  count: number;
}

export interface GenOptions {
  mode: 'random' | 'passphrase' | 'pin';
  length: number;
  upper: boolean;
  lower: boolean;
  digits: boolean;
  symbols: boolean;
  avoidAmbiguous: boolean;
  words: number;
  separator: string;
  capitalize: boolean;
  includeNumber: boolean;
  pinLength: number;
}

export interface Settings {
  vaultView: 'sections' | 'az';
  currency: string; // default for new subscriptions
  /** Old versions kept the name here; it now lives in profile.fullName. */
  name?: string;
  autoLockMin: number; // minutes away (in background / idle) before locking; 0 = right away
  clipboardClearSec: number; // 0 = never
  theme: 'system' | 'light' | 'dark';
  gen: GenOptions;
}

export interface BreachResult {
  count: number;
  hash: string; // short SHA-1 of the password that was checked, so a changed password shows as unchecked
  at: number;
}

export interface AppData {
  v: 1;
  items: Item[];
  /** In display order. */
  folders: Folder[];
  profile: Profile;
  backup: BackupInfo;
  createdAt: number;
  settings: Settings;
  genHistory: { value: string; at: number }[];
  breaches: Record<string, BreachResult>;
  breachCheckedAt?: number;
}
