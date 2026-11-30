import { useMemo, useRef, useState } from 'react';
import { useStore } from '../store';
import { Icon } from '../icons';
import { href } from '../router';
import { Empty, Header, ItemTile, Sheet, useDark } from '../ui';
import type { Folder } from '../types';
import { ago, FOLDER_COLORS, folderColor, newFolder, subtitle } from '../utils';
import { ask } from '../confirm';
import { toast } from '../toast';

export function Folders() {
  const { data, update } = useStore();
  const dark = useDark();
  const [edit, setEdit] = useState<Folder | 'new' | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const active = data.folders.filter((f) => !f.archived);
  const archived = data.folders.filter((f) => f.archived);

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const i of data.items) if (i.folderId && !i.archived) c[i.folderId] = (c[i.folderId] ?? 0) + 1;
    return c;
  }, [data.items]);
  const unfiled = data.items.filter((i) => !i.folderId && !i.archived).length;
  const archivedItems = data.items.filter((i) => i.archived).length;

  /** Moves an active folder to a new position among the active folders (archived ones keep their place at the end). */
  const move = (from: number, to: number) => {
    if (from === to || to < 0 || to >= active.length) return;
    const next = [...active];
    const [f] = next.splice(from, 1);
    next.splice(to, 0, f);
    update((d) => ({ ...d, folders: [...next, ...d.folders.filter((x) => x.archived)] }));
  };

  const setArchived = (f: Folder, value: boolean) => {
    update((d) => ({ ...d, folders: d.folders.map((x) => (x.id === f.id ? { ...x, archived: value || undefined, archivedAt: value ? Date.now() : undefined } : x)) }));
    toast(value ? `"${f.name}" archived` : `"${f.name}" restored`);
  };

  const remove = async (f: Folder) => {
    const n = data.items.filter((i) => i.folderId === f.id).length;
    if (!(await ask(n ? `Delete the folder "${f.name}"? Its ${n} item${n === 1 ? '' : 's'} stay in your vault, just without a folder.` : `Delete the folder "${f.name}"?`, { ok: 'Delete folder' }))) return;
    update((d) => ({ ...d, folders: d.folders.filter((x) => x.id !== f.id), items: d.items.map((i) => (i.folderId === f.id ? { ...i, folderId: undefined } : i)) }));
    setEdit(null);
    toast('Folder deleted');
  };

  return (
    <div className="page narrow">
      <Header
        big
        title="Folders"
        right={
          <button className="btn primary small-btn" onClick={() => setEdit('new')}>
            <Icon name="folderPlus" size={18} /> New folder
          </button>
        }
      />

      {active.length === 0 && archived.length === 0 ? (
        <Empty
          icon="folder"
          title="No folders yet"
          text="Group your items into folders like Work, Family or Banking. You can reorder and archive them any time."
          action={
            <button className="btn primary" onClick={() => setEdit('new')}>
              Create a folder
            </button>
          }
        />
      ) : (
        <section className="section">
          <div className="row-between" style={{ padding: '0 4px' }}>
            <h2 className="label" style={{ margin: 0 }}>
              Your folders
            </h2>
            {active.length > 1 && <span className="muted small">Drag ⠿ to reorder</span>}
          </div>
          {active.length > 0 ? (
            <ReorderList
              ids={active.map((f) => f.id)}
              onMove={move}
              render={(id, handle) => {
                const f = active.find((x) => x.id === id)!;
                return (
                  <div className="folder-row">
                    {handle}
                    <a className="folder-main" href={href(`vault?f=folder:${f.id}`)}>
                      <span className="folder-icon" style={{ color: folderColor(f.color, dark) }}>
                        <Icon name="folder" size={22} fill="currentColor" stroke={0} />
                      </span>
                      <span className="row-main">
                        <span className="row-title">{f.name}</span>
                        <span className="row-sub">
                          {counts[f.id] ?? 0} item{counts[f.id] === 1 ? '' : 's'}
                        </span>
                      </span>
                    </a>
                    <button className="btn-icon soft" onClick={() => setEdit(f)} aria-label={`Options for ${f.name}`}>
                      <Icon name="more" size={20} stroke={3} />
                    </button>
                  </div>
                );
              }}
            />
          ) : (
            <div className="card">
              <Empty icon="folder" title="All folders are archived" text="Restore one below, or create a new folder." />
            </div>
          )}
        </section>
      )}

      <section className="section">
        <div className="card list">
          <a className="row link-row" href={href('vault')}>
            <span className="set-icon">
              <Icon name="vault" size={18} />
            </span>
            <span className="row-main">
              <span className="row-title">Items without a folder</span>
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
                {archived.length} folder{archived.length === 1 ? '' : 's'} · {archivedItems} item{archivedItems === 1 ? '' : 's'}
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
              Archived folders ({archived.length})
            </span>
            <Icon name={showArchived ? 'chevD' : 'chevR'} size={16} />
          </button>
          {showArchived && (
            <div className="card list">
              {archived.map((f) => (
                <div className="row" key={f.id}>
                  <span className="folder-icon" style={{ color: folderColor(f.color, dark), opacity: 0.6 }}>
                    <Icon name="folder" size={22} fill="currentColor" stroke={0} />
                  </span>
                  <a className="row-main" href={href(`vault?f=folder:${f.id}`)} style={{ color: 'inherit' }}>
                    <span className="row-title">{f.name}</span>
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
        <FolderSheet
          folder={edit === 'new' ? null : edit}
          index={edit === 'new' ? -1 : active.findIndex((x) => x.id === edit.id)}
          total={active.length}
          onClose={() => setEdit(null)}
          onSave={(name, color) => {
            if (edit === 'new') {
              if (data.folders.some((f) => f.name.toLowerCase() === name.toLowerCase())) return 'You already have a folder with that name';
              const f = newFolder(name, data.folders, color);
              update((d) => ({ ...d, folders: [...d.folders.filter((x) => !x.archived), f, ...d.folders.filter((x) => x.archived)] }));
              toast(`Folder "${name}" created`);
            } else {
              if (data.folders.some((f) => f.id !== edit.id && f.name.toLowerCase() === name.toLowerCase())) return 'You already have a folder with that name';
              update((d) => ({ ...d, folders: d.folders.map((x) => (x.id === edit.id ? { ...x, name, color } : x)) }));
              toast('Folder saved');
            }
            setEdit(null);
            return null;
          }}
          onMove={(dir) => {
            if (edit === 'new') return;
            const i = active.findIndex((x) => x.id === edit.id);
            move(i, i + dir);
          }}
          onArchive={() => {
            if (edit === 'new') return;
            setArchived(edit, !edit.archived);
            setEdit(null);
          }}
          onDelete={() => edit !== 'new' && remove(edit)}
        />
      )}
    </div>
  );
}

function FolderSheet(props: {
  folder: Folder | null;
  index: number;
  total: number;
  onClose: () => void;
  onSave: (name: string, color: string) => string | null;
  onMove: (dir: -1 | 1) => void;
  onArchive: () => void;
  onDelete: () => void;
}) {
  const { folder } = props;
  const dark = useDark();
  const [name, setName] = useState(folder?.name ?? '');
  const [color, setColor] = useState(folder?.color ?? Object.keys(FOLDER_COLORS)[props.total % Object.keys(FOLDER_COLORS).length]);
  const [error, setError] = useState('');
  return (
    <Sheet title={folder ? 'Edit folder' : 'New folder'} onClose={props.onClose}>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim()) return setError('Give the folder a name');
          const err = props.onSave(name.trim(), color);
          if (err) setError(err);
        }}
      >
        <div className="field">
          <label htmlFor="f-name">Name</label>
          <input id="f-name" className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Work, Family, Banking" maxLength={40} autoFocus={!folder} />
        </div>
        <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }}>
          <legend className="f-label" style={{ marginBottom: 8, fontSize: 13 }}>
            Colour
          </legend>
          <div className="swatches">
            {Object.entries(FOLDER_COLORS).map(([key, c]) => (
              <label key={key} className={`swatch ${color === key ? 'on' : ''}`} style={{ color: dark ? c.dark : c.light }}>
                <input type="radio" name="folder-color" value={key} checked={color === key} onChange={() => setColor(key)} aria-label={c.label} />
                <Icon name="folder" size={24} fill="currentColor" stroke={0} />
              </label>
            ))}
          </div>
        </fieldset>
        {error && (
          <span className="error" role="alert">
            {error}
          </span>
        )}
        <button className="btn primary">{folder ? 'Save' : 'Create folder'}</button>
      </form>
      {folder && (
        <>
          {!folder.archived && props.total > 1 && (
            <div className="grid2">
              <button className="btn secondary" onClick={() => props.onMove(-1)} disabled={props.index <= 0}>
                <Icon name="arrowUp" size={18} /> Move up
              </button>
              <button className="btn secondary" onClick={() => props.onMove(1)} disabled={props.index >= props.total - 1}>
                <Icon name="arrowDown" size={18} /> Move down
              </button>
            </div>
          )}
          <div className="card list">
            <button className="row link-row" onClick={props.onArchive}>
              <span className="set-icon">
                <Icon name="archive" size={18} />
              </span>
              <span className="row-main">
                <span className="row-title">{folder.archived ? 'Restore folder' : 'Archive folder'}</span>
                <span className="row-sub">{folder.archived ? 'Show it and its items in the vault again' : 'Hide it and its items from the vault, search and security check'}</span>
              </span>
            </button>
            <button className="row link-row" onClick={props.onDelete}>
              <span className="set-icon danger">
                <Icon name="trash" size={18} />
              </span>
              <span className="row-main">
                <span className="row-title" style={{ color: 'var(--bad)' }}>
                  Delete folder
                </span>
                <span className="row-sub">Items in it are kept, without a folder</span>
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
  const dark = useDark();
  const folders = data.folders.filter((f) => f.archived);
  const items = data.items.filter((i) => i.archived).sort((a, b) => (b.archivedAt ?? 0) - (a.archivedAt ?? 0));
  const inFolders = data.items.filter((i) => !i.archived && folders.some((f) => f.id === i.folderId)).length;

  const restoreItem = (id: string) => {
    update((d) => ({ ...d, items: d.items.map((i) => (i.id === id ? { ...i, archived: undefined, archivedAt: undefined } : i)) }));
    toast('Restored to vault');
  };
  const restoreFolder = (id: string) => {
    update((d) => ({ ...d, folders: d.folders.map((f) => (f.id === id ? { ...f, archived: undefined, archivedAt: undefined } : f)) }));
    toast('Folder restored');
  };
  const empty = async () => {
    if (!(await ask(`Permanently delete ${items.length} archived item${items.length === 1 ? '' : 's'}? Archived folders and their items are kept.`, { ok: 'Delete permanently' }))) return;
    update((d) => ({ ...d, items: d.items.filter((i) => !i.archived) }));
    toast('Archived items deleted');
  };

  return (
    <div className="page narrow">
      <Header
        title="Archive"
        left={
          <a className="btn-icon" href={href('folders')} aria-label="Back to folders">
            <Icon name="chevL" />
          </a>
        }
      />
      <p className="muted small" style={{ margin: '0 4px', lineHeight: 1.5 }}>
        Archived folders and items are kept safely in your vault and backups, but hidden from the vault, search and the security check.
      </p>
      {folders.length === 0 && items.length === 0 ? (
        <Empty icon="archive" title="Nothing archived" text="Archive an item from its details, or a folder from the Folders screen." />
      ) : (
        <>
          {folders.length > 0 && (
            <section className="section">
              <h2 className="label">
                Folders · {inFolders} item{inFolders === 1 ? '' : 's'} inside
              </h2>
              <div className="card list">
                {folders.map((f) => (
                  <div className="row" key={f.id}>
                    <span className="folder-icon" style={{ color: folderColor(f.color, dark) }}>
                      <Icon name="folder" size={22} fill="currentColor" stroke={0} />
                    </span>
                    <a className="row-main" href={href(`vault?f=folder:${f.id}`)} style={{ color: 'inherit' }}>
                      <span className="row-title">{f.name}</span>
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
