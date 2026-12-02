// Account & sync and Google Drive backups (same features as Ledgerly, PassKey Vault styling).
import { useState } from 'react';
import { ask } from '../confirm';
import { Icon, type IconName } from '../icons';
import { toast } from '../toast';
import { Segmented, Sheet } from '../ui';
import { deleteCloudData, resetPassword, signIn, signInGoogle, signOut, signUp, syncNow, unlockAccount, useSync } from '../cloud/sync';
import { friendly } from '../cloud/backend';
import { backupToDrive, downloadDriveBackup, listDriveBackups, type DriveFile } from '../cloud/drive';
import { installBackup } from '../vault';
import { useStore } from '../store';

export const syncAgo = (t?: number) => {
  if (!t) return '';
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  return new Date(t).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
};

export function GoogleMark() {
  return (
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 48 48">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.3 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.3 0-9.7-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Sign in / create account. Works before the vault is set up too. */
export function AuthSheet({ onClose, onDone, startWith = 'signin' }: { onClose: () => void; onDone?: () => void; startWith?: 'signin' | 'signup' }) {
  const [mode, setMode] = useState<'signin' | 'signup'>(startWith);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const done = () => {
    onDone?.();
    onClose();
  };
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNote('');
    if (!EMAIL.test(email.trim())) return setError("That email doesn't look right.");
    if (password.length < 6) return setError('Password must be at least 6 characters.');
    setBusy(true);
    try {
      if (mode === 'signup') await signUp(email.trim(), password);
      else await signIn(email.trim(), password);
      toast(mode === 'signup' ? 'Account created' : 'Signed in');
      done();
    } catch (err) {
      setError(friendly(err));
    }
    setBusy(false);
  };
  return (
    <Sheet title={mode === 'signup' ? 'Create your account' : 'Sign in'} onClose={onClose}>
      <p className="muted small" style={{ margin: 0, lineHeight: 1.5 }}>
        Use the same account on your phone and in the browser to keep your vault in sync. It's encrypted with your master password before it's uploaded, so the account alone can't open it. If you use Ledgerly, the same account works here.
      </p>
      <button
        className="btn secondary"
        disabled={busy}
        onClick={async () => {
          setError('');
          setBusy(true);
          try {
            await signInGoogle();
            toast('Signed in with Google');
            done();
          } catch (err) {
            setError(friendly(err));
          }
          setBusy(false);
        }}
      >
        <GoogleMark /> Continue with Google
      </button>
      <div className="muted small" style={{ textAlign: 'center', fontWeight: 600 }}>
        or with email
      </div>
      <Segmented<'signin' | 'signup'>
        label="Account"
        value={mode}
        onChange={(m) => {
          setMode(m);
          setError('');
        }}
        options={[
          { value: 'signin', label: 'Sign in' },
          { value: 'signup', label: 'Create account' },
        ]}
      />
      <form className="stack" onSubmit={submit}>
        <div className="field">
          <label htmlFor="a-email">Email</label>
          <input id="a-email" className="input" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
        </div>
        <div className="field">
          <label htmlFor="a-pass">{mode === 'signup' ? 'Choose an account password (6+ characters)' : 'Account password'}</label>
          <div className="input-wrap">
            <input id="a-pass" className="input" type={show ? 'text' : 'password'} autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} value={password} onChange={(e) => setPassword(e.target.value)} />
            <button type="button" className="btn-icon in" aria-label={show ? 'Hide password' : 'Show password'} onClick={() => setShow((v) => !v)}>
              <Icon name={show ? 'eyeOff' : 'eye'} size={18} />
            </button>
          </div>
        </div>
        {mode === 'signup' && (
          <p className="muted small" style={{ margin: 0, lineHeight: 1.5 }}>
            This password is for your account. Your master password still unlocks the vault and encrypts it. Use a different one for each.
          </p>
        )}
        {error && (
          <span className="error" role="alert">
            {error}
          </span>
        )}
        {note && <span className="small accent-text">{note}</span>}
        <button className="btn primary" disabled={busy}>
          {busy ? 'Please wait…' : mode === 'signup' ? 'Create account' : 'Sign in'}
        </button>
        {mode === 'signin' && (
          <button
            type="button"
            className="link-btn"
            style={{ alignSelf: 'center' }}
            onClick={async () => {
              setError('');
              if (!EMAIL.test(email.trim())) return setError('Type your email above first.');
              try {
                await resetPassword(email.trim());
                setNote('We sent a password reset link to ' + email.trim() + '.');
              } catch (err) {
                setError(friendly(err));
              }
            }}
          >
            Forgot account password?
          </button>
        )}
      </form>
    </Sheet>
  );
}

/** Asks for the account's master password (another device uses a different one, or it was changed). */
export function AccountPassSheet({ onClose }: { onClose: () => void }) {
  const [pass, setPass] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Sheet title="Enter your other master password" onClose={onClose}>
      <p className="muted small" style={{ margin: 0, lineHeight: 1.5 }}>
        The vault in your account is locked with a different master password (it was set up or changed on another device). Enter it once: this device switches to it, and the items from both are combined.
      </p>
      <form
        className="stack"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!pass) return;
          setBusy(true);
          setError('');
          try {
            await unlockAccount(pass);
            toast('Synced. This device now uses that master password');
            onClose();
          } catch (err) {
            setError((err as Error).message === 'Wrong password' ? "That master password doesn't open your account's vault" : friendly(err));
            setPass('');
          }
          setBusy(false);
        }}
      >
        <input className="input" type="password" aria-label="Master password" value={pass} onChange={(e) => setPass(e.target.value)} autoFocus autoComplete="current-password" />
        {error && (
          <span className="error" role="alert">
            {error}
          </span>
        )}
        <button className="btn primary" disabled={busy || !pass}>
          {busy ? 'Opening…' : 'Continue'}
        </button>
      </form>
    </Sheet>
  );
}

/** Banner in the vault when sync needs attention. */
export function SyncBanner() {
  const s = useSync();
  const [open, setOpen] = useState(false);
  if (s.status !== 'needs-pass') return null;
  return (
    <>
      <button className="banner warn" onClick={() => setOpen(true)} style={{ width: '100%', textAlign: 'left', font: 'inherit' }}>
        <span className="banner-icon">
          <Icon name="lock" size={20} />
        </span>
        <span className="row-main">
          <span className="row-title">Sync paused</span>
          <span className="row-sub">Enter the master password used on your other device to continue.</span>
        </span>
        <Icon name="chevR" size={18} />
      </button>
      {open && <AccountPassSheet onClose={() => setOpen(false)} />}
    </>
  );
}

function Row({ icon, title, sub, onClick, danger, disabled }: { icon: IconName; title: string; sub?: string; onClick: () => void; danger?: boolean; disabled?: boolean }) {
  return (
    <button className="row link-row" onClick={onClick} disabled={disabled}>
      <span className={`set-icon ${danger ? 'danger' : ''}`}>
        <Icon name={icon} size={18} />
      </span>
      <span className="row-main">
        <span className="row-title" style={danger ? { color: 'var(--bad)' } : undefined}>
          {title}
        </span>
        {sub && <span className="row-sub">{sub}</span>}
      </span>
      <Icon name="chevR" size={18} />
    </button>
  );
}

/** "Account & sync" in Profile. */
export function CloudSection() {
  const s = useSync();
  const [sheet, setSheet] = useState<null | 'auth' | 'pass'>(null);
  const status =
    s.status === 'syncing'
      ? 'Syncing…'
      : s.status === 'synced'
        ? `Synced ${syncAgo(s.lastAt)}`
        : s.status === 'needs-pass'
          ? 'Paused: enter your other master password'
          : s.status === 'offline'
            ? 'Offline: will sync when you’re back online'
            : s.status === 'error'
              ? (s.error ?? 'Sync problem')
              : 'Connecting…';
  const bad = s.status === 'error' || s.status === 'needs-pass';
  return (
    <section className="section">
      <h2 className="label">Account &amp; sync</h2>
      {s.user ? (
        <div className="card list">
          <div className="row">
            <span className={`set-icon ${bad ? 'danger' : ''}`}>
              <Icon name={s.status === 'synced' ? 'check' : 'user'} size={18} />
            </span>
            <span className="row-main">
              <span className="row-title">{s.user.email ?? 'Signed in'}</span>
              <span className="row-sub" style={{ whiteSpace: 'normal', ...(bad ? { color: 'var(--bad)', fontWeight: 600 } : {}) }}>
                {s.user.provider === 'google.com' ? 'Google account · ' : ''}
                {status}
              </span>
            </span>
          </div>
          {s.status === 'needs-pass' ? (
            <Row icon="lock" title="Enter your other master password" sub="Needed once to combine this device with your account" onClick={() => setSheet('pass')} />
          ) : (
            <Row icon="repeat" title="Sync now" sub="Happens automatically after every change" onClick={() => syncNow()} />
          )}
          <Row
            icon="lock"
            title="Sign out of account"
            sub="Keeps the vault on this device; it just stops syncing"
            onClick={async () => {
              if (await ask('Sign out on this device? Your vault stays here; it just stops syncing.', { ok: 'Sign out', danger: false })) {
                await signOut();
                toast('Signed out');
              }
            }}
          />
          <Row
            icon="trash"
            danger
            title="Delete cloud copy"
            sub="Removes the encrypted copy from your account"
            onClick={async () => {
              if (await ask('Delete your vault from the cloud? It stays on this and your other devices, but stops syncing until it is uploaded again.', { ok: 'Delete cloud copy', verify: true })) {
                await deleteCloudData();
                toast('Cloud copy deleted');
              }
            }}
          />
        </div>
      ) : (
        <div className="card form-card">
          <div className="backup-head">
            <span className="backup-icon" style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}>
              <Icon name="repeat" size={22} />
            </span>
            <span className="row-main">
              <span className="row-title">Sync your phone and the web</span>
              <span className="row-sub" style={{ whiteSpace: 'normal' }}>
                Sign in to use PassKey Vault on more than one device. Your vault is encrypted with your master password before upload.
              </span>
            </span>
          </div>
          <button className="btn primary" onClick={() => setSheet('auth')}>
            Sign in or create account
          </button>
        </div>
      )}
      {sheet === 'auth' && <AuthSheet onClose={() => setSheet(null)} />}
      {sheet === 'pass' && <AccountPassSheet onClose={() => setSheet(null)} />}
    </section>
  );
}

/** Google Drive backup buttons, inside the Backup card. */
export function DriveRows() {
  const { lock } = useStore();
  const [busy, setBusy] = useState(false);
  const [files, setFiles] = useState<DriveFile[] | null>(null);
  const when = (t: string) => new Date(t).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
  return (
    <>
      <div className="card list" style={{ background: 'transparent' }}>
        <Row
          icon="upload"
          title={busy ? 'Working…' : 'Back up to Google Drive'}
          sub="Saved in a private app folder in your Drive (keeps the last 10)"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              const f = await backupToDrive();
              toast(`Backed up to Google Drive · ${f.name}`);
            } catch (e) {
              toast(friendly(e));
            }
            setBusy(false);
          }}
        />
        <Row
          icon="download"
          title="Restore from Google Drive"
          sub="Pick one of your Drive backups"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              setFiles(await listDriveBackups());
            } catch (e) {
              toast(friendly(e));
            }
            setBusy(false);
          }}
        />
      </div>
      {files && (
        <Sheet title="Google Drive backups" onClose={() => setFiles(null)}>
          {files.length === 0 ? (
            <p className="muted">No PassKey Vault backups in Drive yet.</p>
          ) : (
            <>
              <p className="muted small" style={{ margin: 0, lineHeight: 1.5 }}>
                Restoring replaces the vault on this device. You'll then unlock it with the master password it was saved with.
              </p>
              <div className="card list">
                {files.map((f) => (
                  <button
                    key={f.id}
                    className="row link-row"
                    onClick={async () => {
                      if (!(await ask(`Restore the backup from ${when(f.createdTime)}? It replaces the vault on this device.`, { ok: 'Restore', verify: true }))) return;
                      try {
                        installBackup(await downloadDriveBackup(f.id));
                        setFiles(null);
                        toast('Restored. Unlock with the backup’s master password.');
                        lock();
                      } catch (e) {
                        toast(friendly(e));
                      }
                    }}
                  >
                    <span className="set-icon">
                      <Icon name="download" size={18} />
                    </span>
                    <span className="row-main">
                      <span className="row-title">{when(f.createdTime)}</span>
                      <span className="row-sub">{f.size ? `${Math.max(1, Math.round(Number(f.size) / 1024))} KB` : f.name}</span>
                    </span>
                    <Icon name="chevR" size={18} />
                  </button>
                ))}
              </div>
            </>
          )}
        </Sheet>
      )}
    </>
  );
}
