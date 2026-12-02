import { useMemo, useState } from 'react';
import { useStore } from '../store';
import { Icon } from '../icons';
import { href } from '../router';
import { Header, useWide } from '../ui';
import type { Profile as ProfileT } from '../types';
import { activeItems, ago, fmtDate, initials, uid } from '../utils';
import { report } from '../security';
import { backupState, saveBackup } from '../backup';
import { toast } from '../toast';
import { Group, Link } from './Settings';
import { CloudSection, DriveRows } from './Cloud';

/** Shrinks a chosen photo to a 256px square JPEG so it fits comfortably inside the encrypted vault. */
async function toAvatar(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const size = 256;
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const s = Math.min(img.naturalWidth, img.naturalHeight);
    c.getContext('2d')!.drawImage(img, (img.naturalWidth - s) / 2, (img.naturalHeight - s) / 2, s, s, 0, 0, size, size);
    return c.toDataURL('image/jpeg', 0.82);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function choosePhoto(): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.onchange = () => resolve(input.files?.[0] ?? null);
    input.oncancel = () => resolve(null);
    input.click();
  });
}

export function Avatar({ profile, size = 88 }: { profile: ProfileT; size?: number }) {
  return profile.photo ? (
    <img className="avatar" src={profile.photo} alt="" width={size} height={size} style={{ width: size, height: size }} />
  ) : (
    <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.36 }} aria-hidden="true">
      {initials(profile)}
    </span>
  );
}

const FIELDS: { key: keyof ProfileT; label: string; type?: string; auto?: string; mode?: 'email' | 'tel' | 'url'; wide?: boolean; multiline?: boolean }[] = [
  { key: 'fullName', label: 'Full name', auto: 'name' },
  { key: 'nickname', label: 'What should we call you?', auto: 'nickname' },
  { key: 'email', label: 'Email', type: 'email', auto: 'email', mode: 'email' },
  { key: 'phone', label: 'Phone', type: 'tel', auto: 'tel', mode: 'tel' },
  { key: 'company', label: 'Company', auto: 'organization' },
  { key: 'jobTitle', label: 'Job title', auto: 'organization-title' },
  { key: 'birthday', label: 'Date of birth', type: 'date', auto: 'bday' },
  { key: 'website', label: 'Website', mode: 'url', auto: 'url' },
  { key: 'city', label: 'City', auto: 'address-level2' },
  { key: 'country', label: 'Country', auto: 'country-name' },
  { key: 'address', label: 'Address', auto: 'street-address', wide: true, multiline: true },
];

export function Profile() {
  const { data, update, lock } = useStore();
  const wide = useWide();
  const p = data.profile;
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<ProfileT>(p);
  const [busy, setBusy] = useState(false);
  const r = useMemo(() => report(data), [data]);
  const active = activeItems(data).length;
  const archived = data.items.length - active + data.folders.filter((f) => f.archived).length;
  const bstate = backupState(data);

  const save = () => {
    update((d) => ({ ...d, profile: { ...draft, fullName: draft.fullName.trim(), nickname: draft.nickname.trim(), email: draft.email.trim() } }));
    setEditing(false);
    toast('Profile saved');
  };

  const photo = async () => {
    const f = await choosePhoto();
    if (!f) return;
    try {
      const photo = await toAvatar(f);
      update((d) => ({ ...d, profile: { ...d.profile, photo } }));
      setDraft((x) => ({ ...x, photo }));
    } catch {
      toast("That image couldn't be opened");
    }
  };

  const backupNow = async () => {
    setBusy(true);
    try {
      await saveBackup(update);
      toast('Backup saved. It opens only with your master password.');
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const saveAsIdentity = () => {
    const now = Date.now();
    const address = [p.address, p.city, p.country].filter(Boolean).join('\n');
    update((d) => ({
      ...d,
      items: [...d.items, { id: uid(), type: 'identity', title: p.fullName || 'My identity', fullName: p.fullName || undefined, email: p.email || undefined, phone: p.phone || undefined, address: address || undefined, createdAt: now, updatedAt: now }],
    }));
    toast('Saved to your vault as an identity');
  };

  const filled = FIELDS.filter((f) => p[f.key]).length;
  const details = FIELDS.filter((f) => f.key !== 'fullName' && f.key !== 'nickname' && p[f.key]);

  return (
    <div className="page narrow">
      <Header
        big
        title="Profile"
        right={
          !wide && (
            <a className="btn-icon" href={href('settings')} aria-label="Settings">
              <Icon name="settings" />
            </a>
          )
        }
      />

      <div className="card profile-card">
        <button className="avatar-btn" onClick={photo} aria-label={p.photo ? 'Change photo' : 'Add a photo'}>
          <Avatar profile={p} />
          <span className="avatar-cam" aria-hidden="true">
            <Icon name="camera" size={15} />
          </span>
        </button>
        <div className="row-main" style={{ gap: 4 }}>
          <span className="profile-name">{p.fullName || 'Add your name'}</span>
          <span className="muted small">{[p.jobTitle, p.company].filter(Boolean).join(' · ') || p.email || 'Your details stay encrypted in your vault'}</span>
          <div className="profile-actions">
            <button
              className="btn secondary small-btn"
              onClick={() => {
                setDraft(p);
                setEditing(!editing);
              }}
              aria-expanded={editing}
            >
              <Icon name="edit" size={16} /> {editing ? 'Close' : 'Edit profile'}
            </button>
            {p.photo && (
              <button className="link-btn" onClick={() => update((d) => ({ ...d, profile: { ...d.profile, photo: undefined } }))}>
                Remove photo
              </button>
            )}
          </div>
        </div>
      </div>

      {editing ? (
        <form
          className="card form-card"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <div className="profile-grid">
            {FIELDS.map((f) => (
              <div className={`field ${f.wide ? 'span2' : ''}`} key={f.key}>
                <label htmlFor={`p-${f.key}`}>{f.label}</label>
                {f.multiline ? (
                  <textarea id={`p-${f.key}`} className="input" rows={2} autoComplete={f.auto} value={draft[f.key] ?? ''} onChange={(e) => setDraft({ ...draft, [f.key]: e.target.value })} />
                ) : (
                  <input id={`p-${f.key}`} className="input" type={f.type ?? 'text'} inputMode={f.mode} autoComplete={f.auto} value={draft[f.key] ?? ''} onChange={(e) => setDraft({ ...draft, [f.key]: e.target.value })} />
                )}
              </div>
            ))}
          </div>
          <div className="grid2">
            <button type="button" className="btn secondary" onClick={() => setEditing(false)}>
              Cancel
            </button>
            <button className="btn primary">Save profile</button>
          </div>
        </form>
      ) : (
        <section className="section">
          <h2 className="label">Your details</h2>
          <div className="card list">
            {details.length === 0 ? (
              <button className="row link-row" onClick={() => setEditing(true)}>
                <span className="set-icon">
                  <Icon name="user" size={18} />
                </span>
                <span className="row-main">
                  <span className="row-title">Complete your profile</span>
                  <span className="row-sub">Email, phone, company, address and more</span>
                </span>
                <Icon name="chevR" size={18} />
              </button>
            ) : (
              details.map((f) => (
                <div className="field-row" key={f.key}>
                  <div className="row-main">
                    <span className="f-label">{f.label}</span>
                    <span className={`f-value ${f.multiline ? 'pre' : ''}`}>{f.type === 'date' && p[f.key] ? fmtDate(new Date(p[f.key] + 'T12:00:00').getTime()) : p[f.key]}</span>
                  </div>
                </div>
              ))
            )}
          </div>
          {filled > 0 && filled < FIELDS.length && (
            <span className="muted small" style={{ padding: '0 4px' }}>
              {filled} of {FIELDS.length} details filled in.{' '}
              <button className="link-btn" onClick={() => setEditing(true)}>
                Add more
              </button>
            </span>
          )}
          {(p.fullName || p.email) && (
            <button className="link-btn" style={{ alignSelf: 'flex-start', padding: '0 4px' }} onClick={saveAsIdentity}>
              Save my details as an identity item (for filling in forms)
            </button>
          )}
        </section>
      )}

      <CloudSection />

      <section className="section" id="backup">
        <h2 className="label">Backup</h2>
        <div className={`card backup-card ${bstate}`}>
          <div className="backup-head">
            <span className="backup-icon">
              <Icon name={bstate === 'ok' && data.backup.lastAt ? 'check' : 'download'} size={22} />
            </span>
            <div className="row-main">
              <span className="row-title">{data.backup.lastAt ? `Last backup ${ago(data.backup.lastAt)}` : 'No backup yet'}</span>
              <span className="row-sub" style={{ whiteSpace: 'normal' }}>
                {bstate === 'due'
                  ? 'Your backup is older than your reminder. Save a new one.'
                  : data.backup.lastAt
                    ? `${data.backup.count} backup${data.backup.count === 1 ? '' : 's'} saved from this device. Each one opens only with the master password it was made with.`
                    : 'Each device keeps its own vault. A backup file lets you restore it if this device is lost, or move it to another device.'}
              </span>
            </div>
          </div>
          <button className="btn primary" onClick={backupNow} disabled={busy || data.items.length === 0}>
            <Icon name="download" size={18} /> {busy ? 'Saving…' : 'Save encrypted backup'}
          </button>
          <a className="btn secondary" href={href('import')}>
            <Icon name="upload" size={18} /> Restore from a backup file
          </a>
          <DriveRows />
          <div className="row backup-remind">
            <span className="row-main">
              <span className="row-title">Remind me to back up</span>
              <span className="row-sub">A reminder appears in your vault</span>
            </span>
            <select className="input select" aria-label="Backup reminder" value={data.backup.remindDays} onChange={(e) => update((d) => ({ ...d, backup: { ...d.backup, remindDays: Number(e.target.value) } }))}>
              <option value={7}>Every week</option>
              <option value={30}>Every month</option>
              <option value={90}>Every 3 months</option>
              <option value={0}>Never</option>
            </select>
          </div>
          <p className="muted small" style={{ margin: 0, lineHeight: 1.5 }}>
            Save backups somewhere other than this device, such as Google Drive, iCloud Drive or email to yourself. They're encrypted, so only your master password opens them.
          </p>
        </div>
      </section>

      <section className="section">
        <h2 className="label">Your vault</h2>
        <div className="summary-grid">
          <a className="summary" href={href('vault')}>
            <span className="summary-n">{active}</span>
            <span className="summary-l">items</span>
          </a>
          <a className="summary" href={href('folders')}>
            <span className="summary-n">{data.folders.filter((f) => !f.archived).length}</span>
            <span className="summary-l">sections</span>
          </a>
          <a className="summary" href={href('archive')}>
            <span className="summary-n">{archived}</span>
            <span className="summary-l">archived</span>
          </a>
          <a className="summary" href={href('security')}>
            <span className="summary-n">{r.checked ? r.score : '–'}</span>
            <span className="summary-l">security score</span>
          </a>
        </div>
        <span className="muted small" style={{ padding: '0 4px' }}>
          Vault created {fmtDate(data.createdAt)}
        </span>
      </section>

      {!wide && (
        <Group title="More">
          <Link icon="settings" label="Settings" sub="Auto-lock, Face ID / fingerprint, theme, master password" to="settings" />
          <Link icon="lock" label="Lock now" onClick={lock} />
        </Group>
      )}
    </div>
  );
}

