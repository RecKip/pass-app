// Three-way merge between this device's vault and the account's copy in the cloud (same approach as RecKip Spend).
// "base" is a fingerprint of the last state both sides agreed on, so we can tell who changed
// (or deleted) what since then, item by item and section by section.
import type { AppData } from '../types';

type Coll = 'items' | 'folders';
type Single = 'settings' | 'profile' | 'backup';
const COLLS: Coll[] = ['items', 'folders'];
const SINGLES: Single[] = ['settings', 'profile', 'backup'];

export interface SyncBase {
  items: Record<Coll, Record<string, string>>;
  singles: Record<Single, string>;
  order: string; // section order
}

export function fnv(s: string) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}
const hashOf = (o: unknown) => fnv(JSON.stringify(o ?? null));
type Rec = { id: string };
const list = (d: AppData, c: Coll) => ((d[c] as Rec[] | undefined) ?? []) as Rec[];

export function baseOf(d: AppData): SyncBase {
  const items = {} as SyncBase['items'];
  for (const c of COLLS) items[c] = Object.fromEntries(list(d, c).map((x) => [x.id, hashOf(x)]));
  const singles = {} as SyncBase['singles'];
  for (const k of SINGLES) singles[k] = hashOf(d[k]);
  return { items, singles, order: hashOf(d.folders.map((f) => f.id)) };
}

export const dataHash = (d: AppData) => hashOf(d);

/**
 * preferRemote decides the rare case where the very same thing was changed on both sides.
 * With no base (the first time this device joins the account) both sides are combined.
 */
export function merge(local: AppData, remote: AppData, base: SyncBase | undefined, preferRemote: boolean): AppData {
  const out: AppData = { ...local };

  for (const c of COLLS) {
    const L = new Map(list(local, c).map((x) => [x.id, x]));
    const R = new Map(list(remote, c).map((x) => [x.id, x]));
    const B = base?.items[c] ?? null;
    const result = new Map<string, Rec>();
    for (const id of new Set([...L.keys(), ...R.keys(), ...(B ? Object.keys(B) : [])])) {
      const l = L.get(id);
      const r = R.get(id);
      if (!B) {
        const pick = l && r ? (preferRemote ? r : l) : (l ?? r);
        if (pick) result.set(id, pick);
        continue;
      }
      const b = B[id];
      const lh = l ? hashOf(l) : undefined;
      const rh = r ? hashOf(r) : undefined;
      let pick: Rec | undefined;
      if (lh === b) pick = r; // only the cloud changed it (or deleted it)
      else if (rh === b) pick = l; // only this device changed it
      else if (lh === rh) pick = l;
      else if (!l || !r) pick = l ?? r; // edited on one side, deleted on the other: keep the edit
      else pick = preferRemote ? r : l;
      if (pick) result.set(id, pick);
    }
    // Order (matters for sections): the side that reordered wins; new ones go at the end.
    const localOrder = list(local, c).map((x) => x.id);
    const remoteOrder = list(remote, c).map((x) => x.id);
    const remoteReordered = c === 'folders' && !!base && hashOf(localOrder) === base.order && hashOf(remoteOrder) !== base.order;
    const first = remoteReordered ? remoteOrder : localOrder;
    const second = remoteReordered ? localOrder : remoteOrder;
    const seen = new Set<string>();
    const ordered: Rec[] = [];
    for (const id of [...first, ...second]) {
      if (seen.has(id) || !result.has(id)) continue;
      seen.add(id);
      ordered.push(result.get(id)!);
    }
    (out as unknown as Record<Coll, Rec[]>)[c] = ordered;
  }

  for (const k of SINGLES) {
    const lh = hashOf(local[k]);
    const rh = hashOf(remote[k]);
    const b = base?.singles[k];
    const pickRemote = b ? lh === b || (rh !== b && preferRemote) : preferRemote;
    (out as unknown as Record<Single, unknown>)[k] = pickRemote ? remote[k] : local[k];
  }

  // Generator history: everything from both sides, newest first, last 20.
  const gen = new Map<string, { value: string; at: number }>();
  for (const h of [...(local.genHistory ?? []), ...(remote.genHistory ?? [])]) if (!gen.has(h.value) || gen.get(h.value)!.at < h.at) gen.set(h.value, h);
  out.genHistory = [...gen.values()].sort((a, b) => b.at - a.at).slice(0, 20);

  // Breach results: keep the newest result per item that still exists.
  const ids = new Set(out.items.map((i) => i.id));
  const breaches: AppData['breaches'] = {};
  for (const src of [remote.breaches ?? {}, local.breaches ?? {}])
    for (const [id, r] of Object.entries(src)) if (ids.has(id) && (!breaches[id] || breaches[id].at < r.at)) breaches[id] = r;
  out.breaches = breaches;
  out.breachCheckedAt = Math.max(local.breachCheckedAt ?? 0, remote.breachCheckedAt ?? 0) || undefined;
  out.createdAt = Math.min(local.createdAt ?? Infinity, remote.createdAt ?? Infinity);
  return out;
}
