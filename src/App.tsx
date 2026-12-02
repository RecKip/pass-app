import { useCallback, useEffect, useMemo, useState } from 'react';
import { initCloud } from './cloud/sync';
import { Icon, type IconName } from './icons';
import { StoreProvider, useStore } from './store';
import { href, useRoute, type Path } from './router';
import type { AppData, Folder, ItemType } from './types';
import type { Session } from './vault';
import { Lock, Logo } from './screens/Lock';
import { ConfirmHost } from './confirm';
import { ToastHost } from './toast';
import { normalize } from './utils';
import { useWide } from './ui';
import { activeItems } from './utils';
import { Folders, Archive } from './screens/Folders';
import { Avatar, Profile } from './screens/Profile';
import { Subscriptions } from './screens/Subscriptions';
import { SectionBadge } from './screens/Folders';
import { childrenOf, itemHidden, topSections } from './sections';
import { subscriptions } from './subscriptions';
import { filterLabel, Vault, type Filter } from './screens/Vault';
import { ItemDetail } from './screens/ItemDetail';
import { EditItem } from './screens/EditItem';
import { Generator } from './screens/Generator';
import { Security } from './screens/Security';
import { Settings } from './screens/Settings';
import { Import } from './screens/Import';
import { report } from './security';

export default function App() {
  const [open, setOpen] = useState<{ session: Session; data: AppData } | null>(null);
  const onOpen = useCallback((session: Session, data: AppData) => setOpen({ session, data: normalize(data) }), []);
  // Reconnect to the account if this device signed in before.
  useEffect(() => {
    initCloud().catch(() => undefined);
  }, []);
  const onLock = useCallback(() => {
    setOpen(null);
    location.hash = '';
  }, []);
  return (
    <>
      {open ? (
        <StoreProvider initial={open.data} session={open.session} onLock={onLock}>
          <Shell />
        </StoreProvider>
      ) : (
        <Lock onOpen={onOpen} />
      )}
      <ConfirmHost />
      <ToastHost />
    </>
  );
}

const TABS: { path: Path; label: string; icon: IconName }[] = [
  { path: 'vault', label: 'Vault', icon: 'vault' },
  { path: 'folders', label: 'Sections', icon: 'layers' },
  { path: 'generator', label: 'Generator', icon: 'dice' },
  { path: 'security', label: 'Security', icon: 'shield' },
  { path: 'profile', label: 'Profile', icon: 'user' },
];

function Shell() {
  const { path, params } = useRoute();
  const wide = useWide();
  const filter = (params.get('f') || 'all') as Filter;

  let screen;
  switch (path) {
    case 'item':
      screen =
        wide && !params.get('back') ? (
          <Vault filter={filter} selected={params.get('id')} />
        ) : (
          <ItemDetail key={params.get('id')} id={params.get('id') ?? ''} back={params.get('back') || (filter === 'all' ? 'vault' : `vault?f=${filter}`)} />
        );
      break;
    case 'subscriptions':
      screen = <Subscriptions />;
      break;
    case 'edit':
      screen = <EditItem key={(params.get('id') ?? '') + (params.get('type') ?? '')} id={params.get('id')} presetType={params.get('type') as ItemType | null} presetFolder={params.get('folder')} back={params.get('back')} />;
      break;
    case 'generator':
      screen = <Generator />;
      break;
    case 'security':
      screen = <Security />;
      break;
    case 'settings':
      screen = <Settings />;
      break;
    case 'import':
      screen = <Import />;
      break;
    case 'profile':
      screen = <Profile />;
      break;
    case 'folders':
      screen = <Folders />;
      break;
    case 'archive':
      screen = <Archive />;
      break;
    default:
      screen = <Vault filter={filter} />;
  }
  const inFolder = filter.startsWith('folder:');
  const active: Path =
    path === 'item' || path === 'edit' ? (inFolder ? 'folders' : 'vault') : path === 'vault' && inFolder ? 'folders' : path === 'archive' ? 'folders' : path === 'subscriptions' ? 'vault' : path === 'import' || path === 'settings' ? 'profile' : path;
  const sideActive: Path = path === 'item' || path === 'edit' ? 'vault' : path;
  const showTabs = wide || path !== 'edit';

  return (
    <div className={wide ? 'shell wide' : `shell ${showTabs ? 'with-tabs' : ''}`}>
      {wide ? <Sidebar active={sideActive} filter={path === 'vault' || path === 'item' ? filter : null} /> : null}
      <main className="main">{screen}</main>
      {!wide && showTabs && (
        <nav className="tabs" aria-label="Main">
          {TABS.map((t) => (
            <a key={t.path} className={`tab ${active === t.path ? 'on' : ''}`} href={href(t.path)} aria-current={active === t.path ? 'page' : undefined}>
              <Icon name={t.icon} size={24} stroke={1.8} />
              {t.label}
            </a>
          ))}
        </nav>
      )}
    </div>
  );
}

function Sidebar({ active, filter }: { active: Path; filter: Filter | null }) {
  const { data, lock } = useStore();
  const counts = useMemo(() => {
    const items = activeItems(data);
    const c: Record<string, number> = { all: 0, fav: 0 };
    for (const i of items) {
      if (i.folderId) c['folder:' + i.folderId] = (c['folder:' + i.folderId] ?? 0) + 1;
      if (itemHidden(data, i)) continue; // hidden sections don't count towards the browse lists
      c.all++;
      if (i.favorite) c.fav++;
      c[i.type] = (c[i.type] ?? 0) + 1;
    }
    return c;
  }, [data]);
  const problems = useMemo(() => report(data).problems, [data]);
  const tops = topSections(data).filter((x) => !x.hidden);
  const hiddenCount = data.folders.filter((x) => x.hidden && !x.archived).length;
  const archived = data.items.filter((i) => i.archived).length + data.folders.filter((x) => x.archived).length;
  const subs = subscriptions(data);
  const sec = (x: Folder, sub = false) => {
    const key = `folder:${x.id}` as Filter;
    const n = (counts[key] ?? 0) + (sub ? 0 : childrenOf(data, x.id).reduce((m, k) => m + (counts[`folder:${k.id}`] ?? 0), 0));
    return (
      <a key={x.id} className={`side-item ${sub ? 'sub' : ''} ${filter === key ? 'on' : ''}`} href={href(`vault?f=${encodeURIComponent(key)}`)}>
        <span className="side-name">
          <SectionBadge f={x} size={sub ? 20 : 24} />
          {x.name}
        </span>
        <span className="side-count">{n}</span>
      </a>
    );
  };
  const f = (x: Filter) => (
    <a key={x} className={`side-item ${filter === x ? 'on' : ''}`} href={href(x === 'all' ? 'vault' : `vault?f=${encodeURIComponent(x)}`)}>
      <span className="side-name">{filterLabel(x, data.folders)}</span>
      <span className="side-count">{counts[x] ?? 0}</span>
    </a>
  );
  return (
    <nav className="sidebar" aria-label="Main">
      <div className="side-brand">
        <Logo size={34} />
        <span>PassKey Vault</span>
      </div>
      <a className="btn primary side-new" href={href('edit?type=login')}>
        <Icon name="plus" size={18} stroke={2.2} /> New item
      </a>
      {f('all')}
      {(['fav', 'login', 'card', 'note', 'wifi', 'identity'] as Filter[]).filter((x) => counts[x]).map((x) => f(x))}
      <a className={`side-item ${active === 'subscriptions' ? 'on' : ''}`} href={href('subscriptions')}>
        <span className="side-name">
          <Icon name="repeat" size={16} /> Subscriptions
        </span>
        <span className="side-count">{subs.length || ''}</span>
      </a>
      <div className="side-label-row">
        <span className="side-label">Sections</span>
        <a className={`side-manage ${active === 'folders' ? 'on' : ''}`} href={href('folders')}>
          Manage
        </a>
      </div>
      {tops.map((x) => [sec(x), ...childrenOf(data, x.id).filter((k) => !k.hidden).map((k) => sec(k, true))])}
      {tops.length === 0 && (
        <a className="side-item muted" href={href('folders')}>
          <span>+ Add sections</span>
        </a>
      )}
      {hiddenCount > 0 && (
        <a className="side-item muted" href={href('folders')}>
          <span className="side-name">
            <Icon name="eyeOff" size={16} /> {hiddenCount} hidden
          </span>
        </a>
      )}
      <a className={`side-item ${active === 'archive' ? 'on' : ''}`} href={href('archive')}>
        <span className="side-name">
          <Icon name="archive" size={16} /> Archive
        </span>
        {archived > 0 && <span className="side-count">{archived}</span>}
      </a>
      <span className="side-label">Tools</span>
      <a className={`side-item ${active === 'security' ? 'on' : ''}`} href={href('security')}>
        <span>Security check</span>
        {problems > 0 && <span className="side-count warn">{problems}</span>}
      </a>
      <a className={`side-item ${active === 'generator' ? 'on' : ''}`} href={href('generator')}>
        <span>Generator</span>
      </a>
      <a className={`side-item ${active === 'settings' ? 'on' : ''}`} href={href('settings')}>
        <span>Settings</span>
      </a>
      <div className="side-foot">
        <a className={`side-profile ${active === 'profile' ? 'on' : ''}`} href={href('profile')}>
          <Avatar profile={data.profile} size={36} />
          <span className="row-main">
            <span className="row-title">{data.profile.fullName || 'Your profile'}</span>
            <span className="row-sub">Profile and backup</span>
          </span>
        </a>
        <button className="btn secondary" onClick={lock}>
          <Icon name="lock" size={18} /> Lock
        </button>
      </div>
    </nav>
  );
}
