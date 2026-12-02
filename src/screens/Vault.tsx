import { useMemo, useState, type ReactNode } from 'react';
import { useStore } from '../store';
import { Icon } from '../icons';
import { go, href } from '../router';
import { Badge, Empty, Header, ItemTile, Segmented, useWide } from '../ui';
import type { AppData, Folder, Item, ItemType } from '../types';
import { activeItems, firstName, matches, subtitle, TYPE_PLURAL } from '../utils';
import { backupState } from '../backup';
import { report } from '../security';
import { byId, childrenOf, itemHidden, sectionHidden, sectionPath, topSections, withChildren } from '../sections';
import { SectionBadge } from './Folders';
import { SubsCard } from './Subscriptions';
import { SyncBanner } from './Cloud';
import { ItemDetail } from './ItemDetail';

export type Filter = 'all' | 'fav' | 'none' | ItemType | `folder:${string}`;

export function filterLabel(f: Filter, folders: Folder[] = []) {
  if (f === 'all') return 'All items';
  if (f === 'fav') return 'Favorites';
  if (f === 'none') return 'Without a section';
  if (f.startsWith('folder:')) return sectionPath({ folders }, folders.find((x) => x.id === f.slice(7))) || 'Section';
  return TYPE_PLURAL[f as ItemType];
}

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

const az = (a: Item, b: Item) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' });

export function Vault({ filter, selected }: { filter: Filter; selected?: string | null }) {
  const { data, update, lock } = useStore();
  const wide = useWide();
  const [q, setQ] = useState('');
  const [showHidden, setShowHidden] = useState(false);
  const [noneOpen, setNoneOpen] = useState(true);
  const health = useMemo(() => report(data), [data]);
  const problems = health.problems;
  const active = useMemo(() => activeItems(data), [data]);
  const folder = filter.startsWith('folder:') ? byId(data, filter.slice(7)) : undefined;
  const backup = backupState(data);
  const view = data.settings.vaultView ?? 'sections';
  const hiddenSections = data.folders.filter((f) => f.hidden && !f.archived);

  // What you browse: not archived, and not in a hidden section (unless you open that section or show hidden ones).
  const browse = useMemo(() => (showHidden ? active : active.filter((i) => !itemHidden(data, i))), [active, data, showHidden]);

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: browse.length, fav: browse.filter((i) => i.favorite).length };
    for (const i of browse) c[i.type] = (c[i.type] ?? 0) + 1;
    return c;
  }, [browse]);

  const list = useMemo(() => {
    let items: Item[];
    if (folder) {
      // Opening a section shows it even if hidden; an archived one can be opened from the Archive.
      const ids = withChildren(data, folder.id);
      items = data.items.filter((i) => i.folderId && ids.includes(i.folderId) && (folder.archived || !i.archived));
    } else items = q ? active : browse; // search finds hidden sections too
    items = items.filter((i) => matches(i, q, sectionPath(data, byId(data, i.folderId))));
    if (filter === 'fav') items = items.filter((i) => i.favorite);
    else if (filter === 'none') items = items.filter((i) => !i.folderId);
    else if (!folder && filter !== 'all') items = items.filter((i) => i.type === filter);
    return items.sort(az);
  }, [data, active, browse, q, filter, folder]);

  const recent = useMemo(
    () =>
      [...browse]
        .filter((i) => i.usedAt)
        .sort((a, b) => (b.usedAt ?? 0) - (a.usedAt ?? 0))
        .slice(0, 4),
    [browse],
  );

  const flags = (i: Item) => {
    const out: { tone: 'good' | 'bad' | 'warn' | 'accent' | 'muted'; text: string }[] = [];
    if ((data.breaches[i.id]?.count ?? 0) > 0) out.push({ tone: 'bad', text: 'Breached' });
    else if (health.reused.some((g) => g.includes(i))) out.push({ tone: 'warn', text: 'Reused' });
    else if (health.weak.includes(i)) out.push({ tone: 'warn', text: 'Weak' });
    if (i.totp) out.push({ tone: 'accent', text: '2FA' });
    if (q && itemHidden(data, i)) out.push({ tone: 'muted', text: 'Hidden' });
    return out.slice(0, 2);
  };

  const showSection = () => q || filter !== 'all' || view === 'az';
  const row = (i: Item) => (
    <a key={i.id} className={`row item-row ${selected === i.id ? 'sel' : ''}`} href={href(`item?id=${i.id}${filter !== 'all' ? '&f=' + encodeURIComponent(filter) : ''}`)}>
      <ItemTile item={i} />
      <span className="row-main">
        <span className="row-title">
          {i.title}
          {i.favorite && (
            <span className="fav-dot" aria-label="Favorite">
              <Icon name="star" size={12} fill="currentColor" stroke={0} />
            </span>
          )}
        </span>
        <span className="row-sub">
          {subtitle(i)}
          {showSection() && i.folderId && !folder ? ` · ${sectionPath(data, byId(data, i.folderId))}` : ''}
        </span>
      </span>
      {flags(i).map((f) => (
        <Badge key={f.text} tone={f.tone}>
          {f.text}
        </Badge>
      ))}
    </a>
  );

  const letters = (items: Item[]) => {
    const m = new Map<string, Item[]>();
    for (const i of items) {
      const k = /[a-z]/i.test(i.title[0] ?? '') ? i.title[0].toUpperCase() : '#';
      m.set(k, [...(m.get(k) ?? []), i]);
    }
    return [...m.entries()].map(([letter, items]) => (
      <section className="section" key={letter}>
        <h2 className="label">{letter}</h2>
        <div className="card list">{items.map(row)}</div>
      </section>
    ));
  };

  const chips: Filter[] = ['all', 'fav', 'login', 'subscription', 'card', 'note', 'wifi', 'identity'];
  const grouped = filter === 'all' && !q && view === 'sections';

  let body: ReactNode;
  if (data.items.length === 0)
    body = (
      <Empty
        icon="key"
        title="Your vault is empty"
        text="Add your first password, or bring everything over from LastPass or your browser."
        action={
          <div className="stack" style={{ width: '100%', maxWidth: 280 }}>
            <a className="btn primary" href={href('edit?type=login')}>
              Add a password
            </a>
            <a className="btn secondary" href={href('import')}>
              Import passwords
            </a>
          </div>
        }
      />
    );
  else if (folder) body = <SectionView data={data} folder={folder} items={list} row={row} q={q} />;
  else if (list.length === 0) body = <Empty icon="search" title="Nothing found" text={q ? `No items match "${q}".` : 'Nothing here yet.'} />;
  else if (grouped)
    body = (
      <>
        {recent.length > 0 && (
          <section className="section">
            <h2 className="label">Recently used</h2>
            <div className="card list">{recent.map(row)}</div>
          </section>
        )}
        {list.some((i) => i.favorite) && (
          <section className="section">
            <h2 className="label">Favorites</h2>
            <div className="card list">{list.filter((i) => i.favorite).map(row)}</div>
          </section>
        )}
        {topSections(data)
          .filter((f) => showHidden || !f.hidden)
          .map((f) => (
            <SectionGroup
              key={f.id}
              data={data}
              folder={f}
              items={list}
              row={row}
              showHidden={showHidden}
              onToggle={() => update((d) => ({ ...d, folders: d.folders.map((x) => (x.id === f.id ? { ...x, collapsed: !x.collapsed || undefined } : x)) }))}
            />
          ))}
        {list.some((i) => !i.folderId) && (
          <section className="section">
            <button className="group-head" onClick={() => setNoneOpen(!noneOpen)} aria-expanded={noneOpen}>
              <span className="sec-badge none" style={{ width: 36, height: 36, borderRadius: 11 }} aria-hidden="true">
                <Icon name="vault" size={18} />
              </span>
              <span className="row-main">
                <span className="row-title">No section</span>
              </span>
              <span className="group-count">{list.filter((i) => !i.folderId).length}</span>
              <Icon name={noneOpen ? 'chevD' : 'chevR'} size={18} />
            </button>
            {noneOpen && <div className="card list">{list.filter((i) => !i.folderId).map(row)}</div>}
          </section>
        )}
        <div className="group-foot">
          {hiddenSections.length > 0 && (
            <button className="link-btn" onClick={() => setShowHidden(!showHidden)}>
              <Icon name={showHidden ? 'eyeOff' : 'eye'} size={15} /> {showHidden ? 'Hide' : 'Show'} {hiddenSections.length} hidden section{hiddenSections.length === 1 ? '' : 's'}
            </button>
          )}
          <a className="link-btn" href={href('folders')}>
            <Icon name="layers" size={15} /> Manage sections
          </a>
        </div>
      </>
    );
  else body = letters(list);

  const listPane = (
    <div className="page vault-list">
      {!wide && !folder && (
        <Header
          big
          sub={firstName(data.profile) ? `${greeting()}, ${firstName(data.profile)}` : greeting()}
          title="Vault"
          right={
            <button className="btn-icon" onClick={lock} aria-label="Lock vault">
              <Icon name="lock" />
            </button>
          }
        />
      )}
      {wide && !folder && <h1 className="pane-title">{filterLabel(filter, data.folders)}</h1>}
      {folder && (
        <div className="folder-head">
          {!wide && (
            <a className="btn-icon" href={href('folders')} aria-label="Back to sections">
              <Icon name="chevL" />
            </a>
          )}
          <SectionBadge f={folder} size={36} />
          <h1 className="pane-title" style={{ padding: 0, flex: 1, minWidth: 0 }}>
            {sectionPath(data, folder)}
          </h1>
          {folder.archived && <Badge tone="muted">Archived</Badge>}
          {!folder.archived && sectionHidden(data, folder) && <Badge tone="muted">Hidden</Badge>}
        </div>
      )}
      <label className="search">
        <Icon name="search" size={18} />
        <input placeholder={folder ? `Search ${folder.name}` : `Search ${active.length} items`} aria-label="Search vault" value={q} onChange={(e) => setQ(e.target.value)} type="search" />
      </label>
      {!wide && !folder && (
        <div className="chips" role="tablist" aria-label="Show">
          {chips
            .filter((c) => c === 'all' || counts[c])
            .map((c) => (
              <button key={c} role="tab" aria-selected={filter === c} className={`chip ${filter === c ? 'on' : ''}`} onClick={() => go(c === 'all' ? 'vault' : c === 'subscription' ? 'subscriptions' : `vault?f=${c}`)}>
                {filterLabel(c, data.folders).replace('All items', 'All')} {counts[c] ?? 0}
              </button>
            ))}
        </div>
      )}
      <SyncBanner />
      {filter === 'all' && !q && (
        <>
          {problems > 0 && (
            <a className="banner warn" href={href('security')}>
              <span className="banner-icon">
                <Icon name="alert" size={20} />
              </span>
              <span className="row-main">
                <span className="row-title">
                  {problems} password{problems === 1 ? ' needs' : 's need'} attention
                </span>
                <span className="row-sub">
                  {[health.breached.length && `${health.breached.length} breached`, health.reusedCount && `${health.reusedCount} reused`, health.weak.length && `${health.weak.length} weak`].filter(Boolean).join(' · ')}
                </span>
              </span>
              <Icon name="chevR" size={18} />
            </a>
          )}
          {backup !== 'ok' && (
            <a className="banner info" href={href('profile')}>
              <span className="banner-icon">
                <Icon name="download" size={20} />
              </span>
              <span className="row-main">
                <span className="row-title">{backup === 'never' ? 'Back up your vault' : 'Time for a fresh backup'}</span>
                <span className="row-sub">{backup === 'never' ? "You haven't saved a backup yet. If this device is lost, so is the vault." : `Your last backup is over ${data.backup.remindDays} days old.`}</span>
              </span>
              <Icon name="chevR" size={18} />
            </a>
          )}
          <SubsCard />
          {data.items.length > 0 && (
            <div className="view-bar">
              <Segmented
                label="Arrange by"
                value={view}
                onChange={(v) => update((d) => ({ ...d, settings: { ...d.settings, vaultView: v } }))}
                options={[
                  { value: 'sections', label: 'By section' },
                  { value: 'az', label: 'A–Z' },
                ]}
              />
            </div>
          )}
        </>
      )}
      {body}
      {!wide && (
        <a className="fab" href={href(`edit?type=login${folder ? '&folder=' + folder.id : ''}`)} aria-label="Add item">
          <Icon name="plus" size={26} stroke={2.4} />
        </a>
      )}
    </div>
  );

  if (!wide) return listPane;
  return (
    <div className="split">
      {listPane}
      <div className="detail-pane">
        {selected && data.items.some((i) => i.id === selected) ? (
          <ItemDetail key={selected} id={selected} embedded back={filter === 'all' ? 'vault' : `vault?f=${filter}`} />
        ) : (
          <Empty icon="vault" title="Select an item" text="Pick something from the list to see its details." />
        )}
      </div>
    </div>
  );
}

/** One collapsible section on the vault's "By section" view, with its sub-sections. */
function SectionGroup({ data, folder, items, row, showHidden, onToggle }: { data: AppData; folder: Folder; items: Item[]; row: (i: Item) => ReactNode; showHidden: boolean; onToggle: () => void }) {
  const kids = childrenOf(data, folder.id).filter((k) => showHidden || !k.hidden);
  const mine = items.filter((i) => i.folderId === folder.id);
  const total = mine.length + kids.reduce((n, k) => n + items.filter((i) => i.folderId === k.id).length, 0);
  const open = !folder.collapsed;
  return (
    <section className="section">
      <div className="group-head-row">
        <button className="group-head" onClick={onToggle} aria-expanded={open}>
          <SectionBadge f={folder} size={36} />
          <span className="row-main">
            <span className="row-title">
              {folder.name} {folder.hidden && <Badge tone="muted">Hidden</Badge>}
            </span>
          </span>
          <span className="group-count">{total}</span>
          <Icon name={open ? 'chevD' : 'chevR'} size={18} />
        </button>
        <a className="btn-icon soft" href={href(`vault?f=folder:${folder.id}`)} aria-label={`Open ${folder.name}`}>
          <Icon name="chevR" size={16} />
        </a>
      </div>
      {open && (
        <>
          {mine.length > 0 && <div className="card list">{mine.map(row)}</div>}
          {kids.map((k) => {
            const ki = items.filter((i) => i.folderId === k.id);
            return (
              <div className="sub-group" key={k.id}>
                <a className="sub-head" href={href(`vault?f=folder:${k.id}`)}>
                  <SectionBadge f={k} size={24} />
                  <span>{k.name}</span>
                  <span className="group-count">{ki.length}</span>
                </a>
                {ki.length > 0 && <div className="card list">{ki.map(row)}</div>}
              </div>
            );
          })}
          {total === 0 && <p className="muted small group-empty">Nothing in {folder.name} yet. Choose it as the section when you add or edit an item.</p>}
        </>
      )}
    </section>
  );
}

/** A single section opened on its own: its items, then each sub-section. */
function SectionView({ data, folder, items, row, q }: { data: AppData; folder: Folder; items: Item[]; row: (i: Item) => ReactNode; q: string }) {
  const kids = childrenOf(data, folder.id, true);
  const mine = items.filter((i) => i.folderId === folder.id);
  if (items.length === 0 && (q || kids.length === 0))
    return q ? (
      <Empty icon="search" title="Nothing found" text={`No items match "${q}".`} />
    ) : (
      <Empty
        icon="layers"
        title={`${folder.name} is empty`}
        text="Add an item here, or choose this section when you edit an item."
        action={
          <a className="btn primary" href={href(`edit?type=login&folder=${folder.id}`)}>
            Add an item
          </a>
        }
      />
    );
  return (
    <>
      {mine.length > 0 && (
        <section className="section">
          {kids.length > 0 && <h2 className="label">In {folder.name}</h2>}
          <div className="card list">{mine.map(row)}</div>
        </section>
      )}
      {kids.map((k) => {
        const ki = items.filter((i) => i.folderId === k.id);
        if (q && !ki.length) return null;
        return (
          <section className="section" key={k.id}>
            <a className="sub-head" href={href(`vault?f=folder:${k.id}`)}>
              <SectionBadge f={k} size={24} />
              <span>{k.name}</span>
              {k.hidden && <Badge tone="muted">Hidden</Badge>}
              <span className="group-count">{ki.length}</span>
            </a>
            {ki.length > 0 ? <div className="card list">{ki.map(row)}</div> : <p className="muted small group-empty">No items yet.</p>}
          </section>
        );
      })}
    </>
  );
}
