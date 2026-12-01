import { useMemo, useRef, useState } from 'react';
import { useStore } from '../store';
import { Icon, type IconName } from '../icons';
import { href } from '../router';
import { Badge, Empty, Header, ItemTile, Sheet, useDark } from '../ui';
import type { AppData, Folder } from '../types';
import { ago, FOLDER_COLORS, folderColor, subtitle } from '../utils';
import { addSection, childrenOf, moveChild, orderTop, placeSection, PRESETS, SECTION_ICONS, sectionIcon, sectionPath, topSections, withChildren } from '../sections';
import { ask } from '../confirm';
import { toast } from '../toast';

export function SectionBadge({ f, size = 40 }: { f: Folder; size?: number }) {
  const dark = useDark();
  const c = folderColor(f.color, dark);
  return (
    <span className="sec-badge" style={{ width: size, height: size, borderRadius: Math.round(size * 0.3), color: c, background: `color-mix(in srgb, ${c} 16%, transparent)` }} aria-hidden="true">
      <Icon name={sectionIcon(f)} size={Math.round(size * 0.5)} />
    </span>
  );
}

type Editing = { mode: 'new'; parentId?: string } | { mode: 'edit'; folder: Folder };

export function Folders() {
  const { data, update } = useStore();
  const [edit, setEdit] = useState<Editing | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const tops = topSections(data);
  const archived = data.folders.filter((f) => f.archived);
  const hiddenCount = data.folders.filter((f) => f.hidden && !f.archived).length;

  // Items directly in each section (not archived).
  const direct = useMemo(() => {
    const c: Record<string, number> = {};
    for (const i of data.items) if (i.folderId && !i.archived) c[i.folderId] = (c[i.folderId] ?? 0) + 1;
    return c;
  }, [data.items]);
  const total = (id: string) => withChildren(data, id).reduce((n, x) => n + (direct[x] ?? 0), 0);
  const unfiled = data.items.filter((i) => !i.folderId && !i.archived).length;
  const archivedItems = data.items.filter((i) => i.archived).length;
  const missing = PRESETS.filter((p) => !data.folders.some((f) => f.name.toLowerCase() === p.name.toLowerCase()));

  const moveTop = (from: number, to: number) => {
    if (from === to || to < 0 || to >= tops.length) return;
    const ids = tops.map((f) => f.id);
    const [x] = ids.splice(from, 1);
    ids.splice(to, 0, x);
    update((d) => ({ ...d, folders: orderTop(d.folders, ids) }));
  };
  const patch = (id: string, p: Partial<Folder>) => update((d) => ({ ...d, folders: d.folders.map((x) => (x.id === id ? { ...x, ...p } : x)) }));
  const toggleHidden = (f: Folder) => {
    patch(f.id, { hidden: !f.hidden || undefined });
    toast(f.hidden ? `"${f.name}" is shown again` : `"${f.name}" hidden from your vault. Search still finds it.`);
  };
  const setArchived = (f: Folder, value: boolean) => {
    patch(f.id, { archived: value || undefined, archivedAt: value ? Date.now() : undefined });
    toast(value ? `"${f.name}" archived` : `"${f.name}" restored`);
  };
  const remove = async (f: Folder) => {
    const ids = withChildren(data, f.id);
    const n = data.items.filter((i) => i.folderId && ids.includes(i.folderId)).length;
    const subs = ids.length - 1;
    const msg = `Delete the section "${f.name}"${subs ? ` and its ${subs} sub-section${subs === 1 ? '' : 's'}` : ''}?${n ? ` Its ${n} item${n === 1 ? '' : 's'} stay in your vault, just without a section.` : ''}`;
    if (!(await ask(msg, { ok: 'Delete section' }))) return;
    update((d) => ({ ...d, folders: d.folders.filter((x) => !ids.includes(x.id)), items: d.items.map((i) => (i.folderId && ids.includes(i.folderId) ? { ...i, folderId: undefined } : i)) }));
    setEdit(null);
    toast('Section deleted');
  };
  const quickAdd = (p: (typeof PRESETS)[number]) => {
    update((d) => ({ ...d, folders: addSection(d.folders, p.name, { color: p.color, icon: p.icon })[0] }));
    toast(`"${p.name}" added`);
  };

  return (
    <div className="page narrow">
      <Header
        big
        title="Sections"
        right={
          <button className="btn primary small-btn" onClick={() => setEdit({ mode: 'new' })}>
            <Icon name="plus" size={18} stroke={2.2} /> New section
          </button>
        }
      />
      <p className="muted small" style={{ margin: '-4px 4px 0', lineHeight: 1.5 }}>
        Organise your passwords by part of your life: Personal, Banks, Work, Clients… Add sub-sections from a section’s ⋯ menu (one per client, say), drag to reorder, and hide what you don’t need to see every day.
      </p>

      {missing.length > 0 && (
        <section className="section">
          <h2 className="label">Quick add</h2>
          <div className="preset-row">
            {missing.slice(0, 8).map((p) => (
              <button key={p.name} className="preset" onClick={() => quickAdd(p)}>
                <SectionBadge f={{ id: '', name: p.name, color: p.color, icon: p.icon, createdAt: 0 }} size={28} />
                {p.name}
                <Icon name="plus" size={14} stroke={2.4} />
              </button>
            ))}
          </div>
        </section>
      )}

      {tops.length === 0 && archived.length === 0 ? (
        <Empty icon="layers" title="No sections yet" text="Tap a suggestion above, or create your own section." />
      ) : (
        <section className="section">
          <div className="row-between" style={{ padding: '0 4px' }}>
            <h2 className="label" style={{ margin: 0 }}>
              Your sections{hiddenCount ? ` · ${hiddenCount} hidden` : ''}
            </h2>
            {tops.length > 1 && <span className="muted small">Drag ⠿ to reorder</span>}
          </div>
          {tops.length > 0 ? (
            <ReorderList
              ids={tops.map((f) => f.id)}
              onMove={moveTop}
              render={(id, handle) => {
                const f = tops.find((x) => x.id === id)!;
                const kids = childrenOf(data, f.id);
                return (
                  <div className={f.hidden ? 'is-hidden' : undefined}>
                    <div className="folder-row">
                      {handle}
                      <a className="folder-main" href={href(`vault?f=folder:${f.id}`)}>
                        <SectionBadge f={f} />
                        <span className="row-main">
                          <span className="row-title">
                            {f.name} {f.hidden && <Badge tone="muted">Hidden</Badge>}
                          </span>
                          <span className="row-sub">
                            {total(f.id)} item{total(f.id) === 1 ? '' : 's'}
                            {kids.length ? ` · ${kids.length} sub-section${kids.length === 1 ? '' : 's'}` : ''}
                          </span>
                        </span>
                      </a>
                      <EyeButton f={f} onClick={() => toggleHidden(f)} />
                      <button className="btn-icon soft" onClick={() => setEdit({ mode: 'edit', folder: f })} aria-label={`Options for ${f.name}`}>
                        <Icon name="more" size={20} stroke={3} />
                      </button>
                    </div>
                    {kids.length > 0 && (
                      <ul className="sub-list">
                        {kids.map((k) => (
                          <li key={k.id} className={`sub-row ${k.hidden ? 'is-hidden' : ''}`}>
                            <a className="folder-main" href={href(`vault?f=folder:${k.id}`)}>
                              <SectionBadge f={k} size={30} />
                              <span className="row-main">
                                <span className="row-title">
                                  {k.name} {k.hidden && <Badge tone="muted">Hidden</Badge>}
                                </span>
                                <span className="row-sub">
                                  {direct[k.id] ?? 0} item{direct[k.id] === 1 ? '' : 's'}
                                </span>
                              </span>
                            </a>
                            <EyeButton f={k} onClick={() => toggleHidden(k)} />
                            <button className="btn-icon soft" onClick={() => setEdit({ mode: 'edit', folder: k })} aria-label={`Options for ${k.name}`}>
                              <Icon name="more" size={20} stroke={3} />
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                    {kids.length > 0 && (
                      <button className="add-sub" onClick={() => setEdit({ mode: 'new', parentId: f.id })}>
                        <Icon name="plus" size={14} stroke={2.4} /> Add sub-section to {f.name}
                      </button>
                    )}
                  </div>
                );
              }}
            />
          ) : (
            <div className="card">
              <Empty icon="layers" title="All sections are archived" text="Restore one below, or create a new section." />
            </div>
          )}
        </section>
      )}

      <section className="section">
        <div className="card list">
          <a className="row link-row" href={href('vault?f=none')}>
            <span className="set-icon">
              <Icon name="vault" size={18} />
            </span>
            <span className="row-main">
              <span className="row-title">Items without a section</span>
              <span className="row-sub">{unfiled} items</span>
            </span>
            <Icon name="chevR" size={18} />
          </a>
          <a className="row link-row" href={href('archive')}>
            <span className="set-icon">
              <Icon name="archive" size={18} />
            </span>
            <span className="row-main">
              <span className="row-title">Archive</span>
              <span className="row-sub">
                {archived.length} section{archived.length === 1 ? '' : 's'} · {archivedItems} item{archivedItems === 1 ? '' : 's'}
              </span>
            </span>
            <Icon name="chevR" size={18} />
          </a>
        </div>
      </section>

      {archived.length > 0 && (
        <section className="section">
          <button className="howto-head label-btn" onClick={() => setShowArchived(!showArchived)} aria-expanded={showArchived}>
            <span className="label" style={{ margin: 0 }}>
              Archived sections ({archived.length})
            </span>
            <Icon name={showArchived ? 'chevD' : 'chevR'} size={16} />
          </button>
          {showArchived && (
            <div className="card list">
              {archived.map((f) => (
                <div className="row" key={f.id}>
                  <SectionBadge f={f} size={34} />
                  <a className="row-main" href={href(`vault?f=folder:${f.id}`)} style={{ color: 'inherit' }}>
                    <span className="row-title">{sectionPath(data, f)}</span>
                    <span className="row-sub">Archived {ago(f.archivedAt)}</span>
                  </a>
                  <button className="btn secondary small-btn" onClick={() => setArchived(f, false)}>
                    Restore
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {edit && (
        <SectionSheet
          key={edit.mode === 'new' ? `new:${edit.parentId ?? ''}` : edit.folder.id}
          data={data}
          editing={edit}
          onClose={() => setEdit(null)}
          onSave={(name, color, icon, parentId) => {
            const clash = (x: Folder) => x.name.toLowerCase() === name.toLowerCase() && (x.parentId ?? '') === (parentId ?? '') && (edit.mode === 'new' || x.id !== edit.folder.id);
            if (data.folders.some(clash)) return parentId ? 'That section already has a sub-section with this name' : 'You already have a section with that name';
            if (edit.mode === 'new') {
              update((d) => ({ ...d, folders: addSection(d.folders, name, { color, icon, parentId })[0] }));
              toast(`"${name}" created`);
            } else {
              const f = edit.folder;
              if (parentId !== f.parentId && parentId && childrenOf(data, f.id, true).length) return 'Move or delete its sub-sections first: sub-sections go one level deep';
              update((d) => {
                const updated = { ...f, name, color, icon, parentId };
                const folders = parentId !== f.parentId ? placeSection(d.folders, updated) : d.folders.map((x) => (x.id === f.id ? updated : x));
                return { ...d, folders };
              });
              toast('Section saved');
            }
            setEdit(null);
            return null;
          }}
          onMove={(dir) => {
            if (edit.mode !== 'edit') return;
            const f = edit.folder;
            if (f.parentId) update((d) => ({ ...d, folders: moveChild(d.folders, f.id, dir) }));
            else {
              const i = tops.findIndex((x) => x.id === f.id);
              moveTop(i, i + dir);
            }
          }}
          onHide={() => {
            if (edit.mode !== 'edit') return;
            toggleHidden(edit.folder);
            setEdit(null);
          }}
          onArchive={() => {
            if (edit.mode !== 'edit') return;
            setArchived(edit.folder, !edit.folder.archived);
            setEdit(null);
          }}
          onDelete={() => edit.mode === 'edit' && remove(edit.folder)}
          onAddSub={() => edit.mode === 'edit' && setEdit({ mode: 'new', parentId: edit.folder.id })}
        />
      )}
    </div>
  );
}

function EyeButton({ f, onClick }: { f: Folder; onClick: () => void }) {
  return (
    <button className={`btn-icon soft ${f.hidden ? '' : 'accent'}`} onClick={onClick} aria-pressed={!f.hidden} aria-label={f.hidden ? `Show ${f.name}` : `Hide ${f.name}`} title={f.hidden ? 'Hidden: tap to show' : 'Shown: tap to hide'}>
      <Icon name={f.hidden ? 'eyeOff' : 'eye'} size={18} />
    </button>
  );
}

function SectionSheet(props: {
  data: AppData;
  editing: Editing;
  onClose: () => void;
  onSave: (name: string, color: string, icon: string, parentId?: string) => string | null;
  onMove: (dir: -1 | 1) => void;
  onHide: () => void;
  onArchive: () => void;
  onDelete: () => void;
  onAddSub: () => void;
}) {
  const { data, editing } = props;
  const folder = editing.mode === 'edit' ? editing.folder : null;
  const dark = useDark();
  const keys = Object.keys(FOLDER_COLORS);
  const [name, setName] = useState(folder?.name ?? '');
  const [color, setColor] = useState(folder?.color ?? keys[data.folders.length % keys.length]);
  const [icon, setIcon] = useState<string>(folder?.icon ?? (editing.mode === 'new' && editing.parentId ? 'user' : 'folder'));
  const [parentId, setParentId] = useState<string | undefined>(folder ? folder.parentId : editing.mode === 'new' ? editing.parentId : undefined);
  const [error, setError] = useState('');
  const parents = topSections(data).filter((f) => f.id !== folder?.id);
  const sibs = folder ? (folder.parentId ? childrenOf(data, folder.parentId) : topSections(data)) : [];
  const idx = folder ? sibs.findIndex((x) => x.id === folder.id) : -1;
  const parentName = parents.find((p) => p.id === parentId)?.name;

  return (
    <Sheet title={folder ? 'Edit section' : parentName ? `New sub-section in ${parentName}` : 'New section'} onClose={props.onClose}>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim()) return setError('Give the section a name');
          const err = props.onSave(name.trim(), color, icon, parentId || undefined);
          if (err) setError(err);
        }}
      >
        <div className="sec-preview">
          <SectionBadge f={{ id: '', name, color, icon, createdAt: 0 }} size={52} />
          <div className="field" style={{ flex: 1 }}>
            <label htmlFor="f-name">Name</label>
            <input id="f-name" className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder={parentName === 'Clients' ? 'e.g. Acme Corp' : 'e.g. Personal, Banks, Work'} maxLength={40} autoFocus={!folder} />
          </div>
        </div>
        {(!folder || !childrenOf(data, folder.id, true).length) && parents.length > 0 && (
          <div className="field">
            <label htmlFor="f-parent">Where</label>
            <select id="f-parent" className="input" value={parentId ?? ''} onChange={(e) => setParentId(e.target.value || undefined)}>
              <option value="">Top-level section</option>
              {parents.map((p) => (
                <option key={p.id} value={p.id}>
                  Inside {p.name}
                </option>
              ))}
            </select>
          </div>
        )}
        <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }}>
          <legend className="f-label" style={{ marginBottom: 8, fontSize: 13 }}>
            Icon
          </legend>
          <div className="swatches">
            {SECTION_ICONS.map((k) => (
              <label key={k} className={`swatch ${icon === k ? 'on' : ''}`} style={{ color: icon === k ? folderColor(color, dark) : 'var(--muted)' }}>
                <input type="radio" name="sec-icon" value={k} checked={icon === k} onChange={() => setIcon(k)} aria-label={k} />
                <Icon name={k as IconName} size={22} />
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }}>
          <legend className="f-label" style={{ marginBottom: 8, fontSize: 13 }}>
            Colour
          </legend>
          <div className="swatches">
            {Object.entries(FOLDER_COLORS).map(([key, c]) => (
              <label key={key} className={`swatch color ${color === key ? 'on' : ''}`} style={{ color: dark ? c.dark : c.light }}>
                <input type="radio" name="folder-color" value={key} checked={color === key} onChange={() => setColor(key)} aria-label={c.label} />
                <span className="dot" />
              </label>
            ))}
          </div>
        </fieldset>
        {error && (
          <span className="error" role="alert">
            {error}
          </span>
        )}
        <button className="btn primary">{folder ? 'Save' : 'Create section'}</button>
      </form>
      {folder && (
        <>
          {!folder.archived && sibs.length > 1 && (
            <div className="grid2">
              <button className="btn secondary" onClick={() => props.onMove(-1)} disabled={idx <= 0}>
                <Icon name="arrowUp" size={18} /> Move up
              </button>
              <button className="btn secondary" onClick={() => props.onMove(1)} disabled={idx >= sibs.length - 1}>
                <Icon name="arrowDown" size={18} /> Move down
              </button>
            </div>
          )}
          <div className="card list">
            {!folder.parentId && !folder.archived && (
              <button className="row link-row" onClick={props.onAddSub}>
                <span className="set-icon">
                  <Icon name="plus" size={18} />
                </span>
                <span className="row-main">
                  <span className="row-title">Add a sub-section</span>
                  <span className="row-sub">e.g. one per client inside Clients, or one per bank inside Banks</span>
                </span>
              </button>
            )}
            <button className="row link-row" onClick={props.onHide}>
              <span className="set-icon">
                <Icon name={folder.hidden ? 'eye' : 'eyeOff'} size={18} />
              </span>
              <span className="row-main">
                <span className="row-title">{folder.hidden ? 'Show section' : 'Hide section'}</span>
                <span className="row-sub">{folder.hidden ? 'Show it in your vault again' : "Keep it out of your vault lists. Search and Security check still include it."}</span>
              </span>
            </button>
            <button className="row link-row" onClick={props.onArchive}>
              <span className="set-icon">
                <Icon name="archive" size={18} />
              </span>
              <span className="row-main">
                <span className="row-title">{folder.archived ? 'Restore section' : 'Archive section'}</span>
                <span className="row-sub">{folder.archived ? 'Bring it and its items back' : 'Put it away completely: out of the vault, search and Security check'}</span>
              </span>
            </button>
            <button className="row link-row" onClick={props.onDelete}>
              <span className="set-icon danger">
                <Icon name="trash" size={18} />
              </span>
              <span className="row-main">
                <span className="row-title" style={{ color: 'var(--bad)' }}>
                  Delete section
                </span>
                <span className="row-sub">Items in it are kept, without a section</span>
              </span>
            </button>
          </div>
        </>
      )}
    </Sheet>
  );
}

/**
 * A list you can reorder by dragging the ⠿ handle (mouse or touch), or with the arrow keys
 * while the handle has focus.
 */
function ReorderList({ ids, onMove, render }: { ids: string[]; onMove: (from: number, to: number) => void; render: (id: string, handle: React.ReactNode) => React.ReactNode }) {
  const rows = useRef<(HTMLLIElement | null)[]>([]);
  const [drag, setDrag] = useState<{ from: number; to: number; dy: number; h: number } | null>(null);
  const start = useRef<{ y: number; mids: number[]; h: number; from: number } | null>(null);
  const [live, setLive] = useState('');

  const onDown = (e: React.PointerEvent, index: number) => {
    if (e.button !== 0) return;
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const rects = rows.current.slice(0, ids.length).map((r) => r!.getBoundingClientRect());
    start.current = { y: e.clientY, mids: rects.map((r) => r.top + r.height / 2), h: rects[index].height, from: index };
    setDrag({ from: index, to: index, dy: 0, h: rects[index].height });
  };
  const onMoveP = (e: React.PointerEvent) => {
    const s = start.current;
    if (!s) return;
    const dy = e.clientY - s.y;
    const center = s.mids[s.from] + dy;
    let to = s.from;
    while (to < ids.length - 1 && center > s.mids[to + 1]) to++;
    while (to > 0 && center < s.mids[to - 1]) to--;
    setDrag({ from: s.from, to, dy, h: s.h });
  };
  const onUp = () => {
    const d = drag;
    start.current = null;
    setDrag(null);
    if (d && d.from !== d.to) {
      onMove(d.from, d.to);
      setLive(`Moved to position ${d.to + 1} of ${ids.length}`);
    }
  };

  const shift = (i: number) => {
    if (!drag || i === drag.from) return 0;
    if (drag.from < drag.to && i > drag.from && i <= drag.to) return -drag.h - 8;
    if (drag.from > drag.to && i < drag.from && i >= drag.to) return drag.h + 8;
    return 0;
  };

  return (
    <>
      <ul className="reorder">
        {ids.map((id, i) => (
          <li
            key={id}
            ref={(el) => {
              rows.current[i] = el;
            }}
            className={`card reorder-item ${drag?.from === i ? 'dragging' : ''}`}
            style={{ transform: `translateY(${drag?.from === i ? drag.dy : shift(i)}px)`, transition: drag && drag.from !== i ? 'transform .15s' : drag ? 'none' : undefined }}
          >
            {render(
              id,
              <button
                type="button"
                className="grip"
                aria-label={`Reorder, position ${i + 1} of ${ids.length}. Use arrow keys to move.`}
                onPointerDown={(e) => onDown(e, i)}
                onPointerMove={onMoveP}
                onPointerUp={onUp}
                onPointerCancel={onUp}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowUp' && i > 0) {
                    e.preventDefault();
                    onMove(i, i - 1);
                    setLive(`Moved to position ${i} of ${ids.length}`);
                    requestAnimationFrame(() => rows.current[i - 1]?.querySelector<HTMLButtonElement>('.grip')?.focus());
                  } else if (e.key === 'ArrowDown' && i < ids.length - 1) {
                    e.preventDefault();
                    onMove(i, i + 1);
                    setLive(`Moved to position ${i + 2} of ${ids.length}`);
                    requestAnimationFrame(() => rows.current[i + 1]?.querySelector<HTMLButtonElement>('.grip')?.focus());
                  }
                }}
              >
                <Icon name="grip" size={20} stroke={3.2} />
              </button>,
            )}
          </li>
        ))}
      </ul>
      <span className="sr-only" aria-live="polite">
        {live}
      </span>
    </>
  );
}

/** Everything archived: folders and single items, with restore. */
export function Archive() {
  const { data, update } = useStore();
  const folders = data.folders.filter((f) => f.archived);
  const items = data.items.filter((i) => i.archived).sort((a, b) => (b.archivedAt ?? 0) - (a.archivedAt ?? 0));
  const inFolders = data.items.filter((i) => !i.archived && folders.some((f) => withChildren(data, f.id).includes(i.folderId ?? ''))).length;

  const restoreItem = (id: string) => {
    update((d) => ({ ...d, items: d.items.map((i) => (i.id === id ? { ...i, archived: undefined, archivedAt: undefined } : i)) }));
    toast('Restored to vault');
  };
  const restoreFolder = (id: string) => {
    update((d) => ({ ...d, folders: d.folders.map((f) => (f.id === id ? { ...f, archived: undefined, archivedAt: undefined } : f)) }));
    toast('Section restored');
  };
  const empty = async () => {
    if (!(await ask(`Permanently delete ${items.length} archived item${items.length === 1 ? '' : 's'}? Archived sections and their items are kept.`, { ok: 'Delete permanently' }))) return;
    update((d) => ({ ...d, items: d.items.filter((i) => !i.archived) }));
    toast('Archived items deleted');
  };

  return (
    <div className="page narrow">
      <Header
        title="Archive"
        left={
          <a className="btn-icon" href={href('folders')} aria-label="Back to sections">
            <Icon name="chevL" />
          </a>
        }
      />
      <p className="muted small" style={{ margin: '0 4px', lineHeight: 1.5 }}>
        Archived sections and items are kept safely in your vault and backups, but hidden from the vault, search and the security check.
      </p>
      {folders.length === 0 && items.length === 0 ? (
        <Empty icon="archive" title="Nothing archived" text="Archive an item from its details, or a section from the Sections screen." />
      ) : (
        <>
          {folders.length > 0 && (
            <section className="section">
              <h2 className="label">
                Sections · {inFolders} item{inFolders === 1 ? '' : 's'} inside
              </h2>
              <div className="card list">
                {folders.map((f) => (
                  <div className="row" key={f.id}>
                    <SectionBadge f={f} size={34} />
                    <a className="row-main" href={href(`vault?f=folder:${f.id}`)} style={{ color: 'inherit' }}>
                      <span className="row-title">{sectionPath(data, f)}</span>
                      <span className="row-sub">Archived {ago(f.archivedAt)}</span>
                    </a>
                    <button className="btn secondary small-btn" onClick={() => restoreFolder(f.id)}>
                      Restore
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}
          {items.length > 0 && (
            <section className="section">
              <h2 className="label">Items</h2>
              <div className="card list">
                {items.map((i) => (
                  <div className="row" key={i.id}>
                    <ItemTile item={i} size={36} />
                    <a className="row-main" href={href(`item?id=${i.id}`)} style={{ color: 'inherit' }}>
                      <span className="row-title">{i.title}</span>
                      <span className="row-sub">
                        {subtitle(i)} · archived {ago(i.archivedAt)}
                      </span>
                    </a>
                    <button className="btn secondary small-btn" onClick={() => restoreItem(i.id)}>
                      Restore
                    </button>
                  </div>
                ))}
              </div>
              <button className="btn danger-ghost" onClick={empty}>
                <Icon name="trash" size={18} /> Delete archived items
              </button>
            </section>
          )}
        </>
      )}
    </div>
  );
}
