// Sections (stored as "folders"): ordering, sub-sections, show / hide, ready-made suggestions.
import type { AppData, Folder, Item } from './types';
import type { IconName } from './icons';
import { newFolder } from './utils';

export const SECTION_ICONS: IconName[] = ['folder', 'user', 'bank', 'briefcase', 'building', 'users', 'home', 'cart', 'repeat', 'bolt', 'chat', 'heart', 'code', 'plane', 'gamepad', 'globe', 'card', 'key'];

export const PRESETS: { name: string; icon: IconName; color: string }[] = [
  { name: 'Personal', icon: 'user', color: 'blue' },
  { name: 'Banks', icon: 'bank', color: 'green' },
  { name: 'Work', icon: 'briefcase', color: 'amber' },
  { name: 'Company', icon: 'building', color: 'purple' },
  { name: 'Clients', icon: 'users', color: 'teal' },
  { name: 'Family', icon: 'home', color: 'pink' },
  { name: 'Shopping', icon: 'cart', color: 'red' },
  { name: 'Social', icon: 'chat', color: 'blue' },
  { name: 'Utilities & bills', icon: 'bolt', color: 'gray' },
  { name: 'Travel', icon: 'plane', color: 'teal' },
  { name: 'Development', icon: 'code', color: 'purple' },
  { name: 'Entertainment', icon: 'gamepad', color: 'pink' },
];

export const sectionIcon = (f: Folder): IconName => (SECTION_ICONS.includes(f.icon as IconName) ? (f.icon as IconName) : 'folder');

export const byId = (d: Pick<AppData, 'folders'>, id?: string) => (id ? d.folders.find((f) => f.id === id) : undefined);
export const parentOf = (d: Pick<AppData, 'folders'>, f: Folder) => byId(d, f.parentId);

/** Top-level sections in display order (archived ones excluded unless asked). */
export const topSections = (d: Pick<AppData, 'folders'>, withArchived = false) => d.folders.filter((f) => !f.parentId && (withArchived || !f.archived));
export const childrenOf = (d: Pick<AppData, 'folders'>, id: string, withArchived = false) => d.folders.filter((f) => f.parentId === id && (withArchived || !f.archived));

/** "Clients › Acme Corp" */
export function sectionPath(d: Pick<AppData, 'folders'>, f?: Folder) {
  if (!f) return '';
  const p = parentOf(d, f);
  return p ? `${p.name} › ${f.name}` : f.name;
}

/** A section counts as archived / hidden if it, or its parent, is. */
export const sectionArchived = (d: Pick<AppData, 'folders'>, f?: Folder) => !!f && (!!f.archived || !!parentOf(d, f)?.archived);
export const sectionHidden = (d: Pick<AppData, 'folders'>, f?: Folder) => !!f && (!!f.hidden || !!parentOf(d, f)?.hidden);
export const itemHidden = (d: Pick<AppData, 'folders'>, i: Item) => sectionHidden(d, byId(d, i.folderId));

/** The id and all sub-section ids under it. */
export const withChildren = (d: Pick<AppData, 'folders'>, id: string) => [id, ...d.folders.filter((f) => f.parentId === id).map((f) => f.id)];

/**
 * Rebuilds the folders array so each top-level section is followed by its sub-sections,
 * in the given top-level order. Sections not listed (e.g. archived) keep their order at the end.
 */
export function orderTop(folders: Folder[], topIds: string[]): Folder[] {
  const out: Folder[] = [];
  const seen = new Set<string>();
  const push = (f: Folder) => {
    if (seen.has(f.id)) return;
    seen.add(f.id);
    out.push(f);
  };
  for (const id of topIds) {
    const f = folders.find((x) => x.id === id);
    if (!f) continue;
    push(f);
    folders.filter((c) => c.parentId === id).forEach(push);
  }
  for (const f of folders) if (!f.parentId) {
    push(f);
    folders.filter((c) => c.parentId === f.id).forEach(push);
  }
  folders.forEach(push); // orphans
  return out;
}

/** Moves a sub-section up or down among its siblings. */
export function moveChild(folders: Folder[], id: string, dir: -1 | 1): Folder[] {
  const f = folders.find((x) => x.id === id);
  if (!f?.parentId) return folders;
  const sibs = folders.filter((x) => x.parentId === f.parentId);
  const i = sibs.findIndex((x) => x.id === id);
  const j = i + dir;
  if (j < 0 || j >= sibs.length) return folders;
  const a = folders.indexOf(sibs[i]);
  const b = folders.indexOf(sibs[j]);
  const next = [...folders];
  [next[a], next[b]] = [next[b], next[a]];
  return next;
}

/** Puts a section in its place: at the end of the top level, or after its parent's last sub-section. */
export function placeSection(folders: Folder[], f: Folder): Folder[] {
  const rest = folders.filter((x) => x.id !== f.id);
  if (!f.parentId) return orderTop([...rest, f], [...topSections({ folders: rest }).map((x) => x.id), f.id]);
  const idx = rest.reduce((n, x, k) => (x.id === f.parentId || x.parentId === f.parentId ? k : n), rest.length - 1);
  const next = [...rest];
  next.splice(idx + 1, 0, f);
  return next;
}

export function addSection(folders: Folder[], name: string, opts: { color?: string; icon?: string; parentId?: string } = {}): [Folder[], Folder] {
  const f: Folder = { ...newFolder(name, folders, opts.color), icon: opts.icon, parentId: opts.parentId };
  return [placeSection(folders, f), f];
}
