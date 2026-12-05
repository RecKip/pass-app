// Encrypted local vault.
// Everything is serialised to JSON and encrypted with AES-256-GCM before it is stored.
// The key is derived from the master password with PBKDF2-SHA256 (600,000 rounds, OWASP 2023)
// and a random per-vault salt. The key lives only in memory while the vault is unlocked,
// and the master password itself is never stored (except by the phone's secure biometric store, if turned on).

import type { AppData } from './types';

const VAULT_KEY = 'reckip-pass.vault.v1';
const META_KEY = 'reckip-pass.meta.v1';
/** Backup file app id. Files made before the rename say 'passkey' and still open. */
const BACKUP_APP = 'reckip-pass';
const isBackupApp = (app?: string) => app === BACKUP_APP || app === 'passkey';
export const ITERATIONS = 600_000;

const enc = new TextEncoder();
const dec = new TextDecoder();
const memory: Record<string, string> = {};

function getItem(k: string): string | null {
  try {
    return localStorage.getItem(k);
  } catch {
    return memory[k] ?? null;
  }
}
function setItem(k: string, v: string) {
  try {
    localStorage.setItem(k, v);
  } catch {
    memory[k] = v;
  }
}
function removeItem(k: string) {
  try {
    localStorage.removeItem(k);
  } catch {
    delete memory[k];
  }
}

export const toB64 = (b: Uint8Array) => {
  let s = '';
  b.forEach((x) => (s += String.fromCharCode(x)));
  return btoa(s);
};
export const fromB64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

interface VaultBlob {
  v: 1;
  iter: number;
  salt: string;
  iv: string;
  data: string;
}

export interface Session {
  key: CryptoKey;
  salt: Uint8Array<ArrayBuffer>;
  iter: number;
}

async function deriveKey(pass: string, salt: Uint8Array<ArrayBuffer>, iter = ITERATIONS) {
  const base = await crypto.subtle.importKey('raw', enc.encode(pass.normalize('NFKC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: iter, hash: 'SHA-256' },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export function hasVault() {
  return !!getItem(VAULT_KEY);
}

/** Non-secret settings the lock screen needs before the vault is open. */
export interface Meta {
  biometric: boolean;
  theme: 'system' | 'light' | 'dark';
  hint?: string;
  failed: number;
  lockedUntil?: number;
}
export function getMeta(): Meta {
  let m: Partial<Meta> = {};
  try {
    m = JSON.parse(getItem(META_KEY) || '{}');
  } catch {
    /* ignore */
  }
  return {
    biometric: !!m.biometric,
    theme: m.theme === 'dark' || m.theme === 'light' ? m.theme : 'system',
    hint: typeof m.hint === 'string' && m.hint ? m.hint : undefined,
    failed: typeof m.failed === 'number' ? m.failed : 0,
    lockedUntil: typeof m.lockedUntil === 'number' ? m.lockedUntil : undefined,
  };
}
export function setMeta(patch: Partial<Meta>) {
  setItem(META_KEY, JSON.stringify({ ...getMeta(), ...patch }));
}

async function seal(session: Session, data: AppData): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, session.key, enc.encode(JSON.stringify(data)));
  const blob: VaultBlob = { v: 1, iter: session.iter, salt: toB64(session.salt), iv: toB64(iv), data: toB64(new Uint8Array(ct)) };
  return JSON.stringify(blob);
}

async function unseal(blobText: string, pass: string): Promise<{ session: Session; data: AppData }> {
  const blob = JSON.parse(blobText) as VaultBlob;
  const salt = fromB64(blob.salt);
  const key = await deriveKey(pass, salt, blob.iter);
  let plain: ArrayBuffer;
  try {
    plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(blob.iv) }, key, fromB64(blob.data));
  } catch {
    throw new Error('Wrong password');
  }
  return { session: { key, salt, iter: blob.iter }, data: JSON.parse(dec.decode(plain)) as AppData };
}

export async function writeVault(session: Session, data: AppData) {
  setItem(VAULT_KEY, await seal(session, data));
}

// ---------- cloud sync helpers (same shape as RecKip Spend) ----------

/** Encrypts data with the open session, for upload. */
export const sealWith = (session: Session, data: AppData) => seal(session, data);

/** Opens a blob with the current key; null if it was locked with a different master password. */
export async function openWithSession(session: Session, blobText: string): Promise<AppData | null> {
  const blob = JSON.parse(blobText) as VaultBlob;
  if (blob.salt !== toB64(session.salt)) return null;
  try {
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(blob.iv) }, session.key, fromB64(blob.data));
    return JSON.parse(dec.decode(plain)) as AppData;
  } catch {
    return null;
  }
}

/** Opens a blob with a master password. Throws "Wrong password" if it doesn't match. */
export const openBlob = (blobText: string, pass: string) => unseal(blobText, pass);

/** Makes a session (e.g. the account's) this device's own: rewrites the local vault with it. */
export async function adoptSession(session: Session, data: AppData) {
  await writeVault(session, data);
  setMeta({ failed: 0, lockedUntil: undefined });
}

/** A stable random id for this device (not secret). */
export function deviceId() {
  let id = getItem('reckip-pass.device');
  if (!id) {
    id = Math.random().toString(36).slice(2) + Date.now().toString(36);
    setItem('reckip-pass.device', id);
  }
  return id;
}

export const store = { get: getItem, set: setItem, remove: removeItem };

export async function createVault(pass: string, data: AppData): Promise<Session> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const session: Session = { key: await deriveKey(pass, salt), salt, iter: ITERATIONS };
  await writeVault(session, data);
  setMeta({ failed: 0, lockedUntil: undefined });
  return session;
}

export async function openVault(pass: string): Promise<{ session: Session; data: AppData }> {
  const raw = getItem(VAULT_KEY);
  if (!raw) throw new Error('No vault on this device');
  return unseal(raw, pass);
}

export async function checkPassword(pass: string) {
  try {
    await openVault(pass);
    return true;
  } catch {
    return false;
  }
}

/** Re-encrypts everything under a new master password (new salt, new key). */
export const changePassword = (pass: string, data: AppData) => createVault(pass, data);

// ---------- backups ----------

/** The encrypted vault exactly as stored: unreadable without the master password. */
export function exportBackup(): string | null {
  const raw = getItem(VAULT_KEY);
  if (!raw) return null;
  return JSON.stringify({ app: BACKUP_APP, exportedAt: new Date().toISOString(), vault: JSON.parse(raw) });
}

/** Opens a RecKip Pass backup file with its master password, without touching this device's vault. */
export async function openBackup(text: string, pass: string) {
  let parsed: { app?: string; vault?: VaultBlob };
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('This is not a RecKip Pass backup file');
  }
  if (!isBackupApp(parsed.app) || !parsed.vault?.salt || !parsed.vault.iv || !parsed.vault.data) throw new Error('This is not a RecKip Pass backup file');
  return unseal(JSON.stringify(parsed.vault), pass);
}

/** Replaces this device's vault with a backup file (used from the welcome screen). */
export function installBackup(text: string) {
  const parsed = JSON.parse(text);
  if (!isBackupApp(parsed.app) || !parsed.vault?.salt) throw new Error('This is not a RecKip Pass backup file');
  setItem(VAULT_KEY, JSON.stringify(parsed.vault));
  setMeta({ biometric: false, failed: 0, lockedUntil: undefined });
}

export function wipeVault() {
  removeItem(VAULT_KEY);
  removeItem(META_KEY);
  removeItem('reckip-pass.sync.v1');
}

// ---------- brute-force slow-down on this device ----------

export function noteFailedUnlock() {
  const m = getMeta();
  const failed = m.failed + 1;
  // After 5 wrong tries, wait 30s, doubling each time (max 15 minutes).
  const wait = failed >= 5 ? Math.min(15 * 60_000, 30_000 * 2 ** (failed - 5)) : 0;
  setMeta({ failed, lockedUntil: wait ? Date.now() + wait : undefined });
  return wait;
}
export const noteGoodUnlock = () => setMeta({ failed: 0, lockedUntil: undefined });
