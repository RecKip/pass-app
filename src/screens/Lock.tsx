import { useCallback, useEffect, useRef, useState } from 'react';
import { Icon } from '../icons';
import type { AppData } from '../types';
import { createVault, getMeta, hasVault, installBackup, noteFailedUnlock, noteGoodUnlock, openVault, setMeta, wipeVault, type Session } from '../vault';
import { BioName, bioName, biometricAvailable, biometricEnabled, disableBiometric, enableBiometric, pickFile, unlockWithBiometric } from '../platform';
import { ask } from '../confirm';
import { emptyData } from '../utils';
import { estimate } from '../strength';
import { StrengthBar } from '../ui';
import { fetchAccountData, restoreFromAccount, signOut, useSync } from '../cloud/sync';
import { friendly, type Remote } from '../cloud/backend';
import { AuthSheet } from './Cloud';

export function Lock({ onOpen }: { onOpen: (s: Session, d: AppData) => void }) {
  const [mode, setMode] = useState<'unlock' | 'welcome' | 'setup'>(hasVault() ? 'unlock' : 'welcome');
  if (mode === 'unlock') return <Unlock onOpen={onOpen} onReset={() => setMode('welcome')} />;
  if (mode === 'setup') return <Setup onOpen={onOpen} onBack={() => setMode('welcome')} />;
  return <Welcome onOpen={onOpen} onCreate={() => setMode('setup')} onRestored={() => setMode('unlock')} />;
}

export function Logo({ size = 96 }: { size?: number }) {
  // RecKip Pass app icon (RecKip "Card stack" brand), drawn inline so it stays sharp at any size.
  return (
    <span className="logo brand-logo" style={{ width: size, height: size, borderRadius: size * 0.25 }} aria-hidden="true">
      <svg width={size} height={size} viewBox="0 0 64 64">
        <rect width="64" height="64" rx="16" fill="#1C7ED6" />
        <rect x="16" y="13" width="38" height="28" rx="7" fill="#fff" fillOpacity=".38" />
        <rect x="10" y="22" width="38" height="28" rx="7" fill="#fff" />
        <circle cx="23" cy="36" r="5" fill="none" stroke="#1C7ED6" strokeWidth="3.5" />
        <path d="M28 36h13M37 36v4.5" fill="none" stroke="#1C7ED6" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </span>
  );
}

function Welcome({ onOpen, onCreate, onRestored }: { onOpen: (s: Session, d: AppData) => void; onCreate: () => void; onRestored: () => void }) {
  const [error, setError] = useState('');
  const sync = useSync();
  const [authOpen, setAuthOpen] = useState(false);
  const [remote, setRemote] = useState<Remote | null>(null);
  const [checking, setChecking] = useState(false);
  const [checked, setChecked] = useState(false);

  // Signed in (now or from before): look for a vault in the account.
  const lookUp = useCallback(async () => {
    setChecking(true);
    setError('');
    try {
      const r = await fetchAccountData();
      if (r) setRemote(r);
    } catch (e) {
      setError(friendly(e));
    }
    setChecking(false);
    setChecked(true);
  }, []);
  useEffect(() => {
    if (sync.user && !checked && !checking) lookUp();
  }, [sync.user, checked, checking, lookUp]);

  if (remote && sync.user) return <RestoreFromAccount remote={remote} email={sync.user.email ?? ''} onOpen={onOpen} onCancel={() => setRemote(null)} />;

  const restore = async () => {
    setError('');
    const f = await pickFile('.json,application/json');
    if (!f) return;
    try {
      installBackup(f.text);
      onRestored();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  return (
    <main className="lock">
      <div className="lock-top">
        <Logo />
        <h1 className="lock-title">RecKip Pass</h1>
        <p className="lock-sub">All your passwords, cards and notes in one encrypted vault, on web, Android and iPhone.</p>
      </div>
      <ul className="welcome-list">
        <li>
          <Icon name="lock" size={18} />
          <span>Encrypted on your device with AES-256. Only your master password opens it.</span>
        </li>
        <li>
          <Icon name="shield" size={18} />
          <span>Spots weak, reused and breached passwords.</span>
        </li>
        <li>
          <Icon name="clock" size={18} />
          <span>Built-in two-factor codes, so you don't need a separate authenticator app.</span>
        </li>
        <li>
          <Icon name="upload" size={18} />
          <span>Moving over? Import from LastPass, Chrome, Apple Passwords or Bitwarden.</span>
        </li>
      </ul>
      <div className="lock-actions">
        {sync.user ? (
          <div className="banner info" style={{ alignItems: 'center' }}>
            <span className="banner-icon">
              <Icon name="user" size={20} />
            </span>
            <span className="row-main">
              <span className="row-sub" style={{ whiteSpace: 'normal', color: 'var(--ink)' }}>
                {checking ? (
                  'Looking for your vault…'
                ) : (
                  <>
                    Signed in as <strong>{sync.user.email}</strong>. No vault in this account yet: create one below and it will sync.
                  </>
                )}
              </span>
            </span>
            <button
              className="link-btn"
              onClick={() => {
                setChecked(false);
                signOut();
              }}
            >
              Switch
            </button>
          </div>
        ) : null}
        <button className="btn primary" onClick={onCreate}>
          Create my vault
        </button>
        {!sync.user && (
          <button className="btn secondary" onClick={() => setAuthOpen(true)}>
            <Icon name="user" size={18} /> Sign in to sync or restore
          </button>
        )}
        <button className="btn ghost" onClick={restore}>
          Restore from a backup file
        </button>
        {error && (
          <span className="error" role="alert">
            {error}
          </span>
        )}
      </div>
      {authOpen && <AuthSheet onClose={() => setAuthOpen(false)} onDone={() => setChecked(false)} />}
    </main>
  );
}

/** A fresh device signed in to an account that already has a vault: open it with the master password. */
function RestoreFromAccount({ remote, email, onOpen, onCancel }: { remote: Remote; email: string; onOpen: (s: Session, d: AppData) => void; onCancel: () => void }) {
  const [pass, setPass] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <main className="lock">
      <div className="lock-top">
        <Logo />
        <h1 className="lock-title">Your vault is ready</h1>
        <p className="lock-sub">
          Signed in as <strong>{email}</strong>. Enter your master password to open your vault on this device.
        </p>
      </div>
      <form
        className="stack"
        style={{ width: '100%', marginTop: 'auto' }}
        onSubmit={async (e) => {
          e.preventDefault();
          if (!pass) return;
          setBusy(true);
          setError('');
          try {
            const { session, data } = await restoreFromAccount(remote, pass);
            noteGoodUnlock();
            onOpen(session, data);
          } catch (err) {
            setError((err as Error).message === 'Wrong password' ? 'Wrong master password, try again' : friendly(err));
            setPass('');
            setBusy(false);
          }
        }}
      >
        <div className="field">
          <label htmlFor="r-pass">Master password</label>
          <div className="input-wrap">
            <input id="r-pass" className="input" type={show ? 'text' : 'password'} value={pass} onChange={(e) => setPass(e.target.value)} autoFocus autoComplete="current-password" />
            <button type="button" className="btn-icon in" onClick={() => setShow(!show)} aria-label={show ? 'Hide password' : 'Show password'}>
              <Icon name={show ? 'eyeOff' : 'eye'} size={18} />
            </button>
          </div>
        </div>
        {error && (
          <span className="error" role="alert">
            {error}
          </span>
        )}
        <button className="btn primary" disabled={busy || !pass}>
          {busy ? 'Opening…' : 'Open my vault'}
        </button>
        <button
          type="button"
          className="link-btn"
          style={{ alignSelf: 'center' }}
          onClick={async () => {
            await signOut();
            onCancel();
          }}
        >
          Use a different account
        </button>
      </form>
    </main>
  );
}

function Setup({ onOpen, onBack }: { onOpen: (s: Session, d: AppData) => void; onBack: () => void }) {
  const [name, setName] = useState('');
  const [pass, setPass] = useState('');
  const [pass2, setPass2] = useState('');
  const [hint, setHint] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [step, setStep] = useState<'form' | 'bio'>('form');
  const opened = useRef<{ s: Session; d: AppData } | null>(null);
  const s = estimate(pass);

  const submit = async () => {
    setError('');
    if (pass.length < 10) return setError('Use at least 10 characters. A few random words works well.');
    if (s.level < 2) return setError('That password is too easy to guess. Make it longer or less predictable.');
    if (pass !== pass2) return setError("The two passwords don't match");
    if (hint && pass.toLowerCase().includes(hint.toLowerCase())) return setError("The hint can't contain the password");
    setBusy(true);
    const data = emptyData(name.trim());
    const session = await createVault(pass, data);
    setMeta({ hint: hint.trim() || undefined });
    opened.current = { s: session, d: data };
    setBusy(false);
    if (await biometricAvailable()) setStep('bio');
    else onOpen(session, data);
  };

  if (step === 'bio')
    return (
      <main className="lock">
        <div className="lock-top">
          <span className="logo" style={{ width: 96, height: 96, borderRadius: 30, color: 'var(--accent)' }}>
            <Icon name={bioName() === 'Face ID' ? 'face' : 'finger'} size={48} stroke={1.5} />
          </span>
          <h1 className="lock-title">Unlock with {bioName()}?</h1>
          <p className="lock-sub">Open your vault with {bioName()} instead of typing your master password every time. You can change this later in Settings.</p>
        </div>
        <div className="lock-actions">
          <button
            className="btn primary"
            onClick={async () => {
              try {
                await enableBiometric(pass);
              } catch {
                /* cancelled */
              }
              onOpen(opened.current!.s, opened.current!.d);
            }}
          >
            Turn on {bioName()}
          </button>
          <button className="btn ghost" onClick={() => onOpen(opened.current!.s, opened.current!.d)}>
            Not now
          </button>
        </div>
      </main>
    );

  return (
    <main className="lock">
      <button className="btn-icon lock-back" onClick={onBack} aria-label="Back">
        <Icon name="chevL" />
      </button>
      <div className="lock-top" style={{ paddingTop: 24 }}>
        <h1 className="lock-title">Create your master password</h1>
        <p className="lock-sub">This is the one password you'll need to remember. It encrypts your whole vault and can't be recovered if you forget it.</p>
      </div>
      <form
        className="stack"
        style={{ width: '100%' }}
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <div className="field">
          <label htmlFor="s-name">Your name (optional)</label>
          <input id="s-name" className="input" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
        </div>
        <div className="field">
          <label htmlFor="s-pass">Master password</label>
          <div className="input-wrap">
            <input id="s-pass" className="input" type={show ? 'text' : 'password'} value={pass} onChange={(e) => setPass(e.target.value)} autoComplete="new-password" autoFocus />
            <button type="button" className="btn-icon in" onClick={() => setShow(!show)} aria-label={show ? 'Hide password' : 'Show password'}>
              <Icon name={show ? 'eyeOff' : 'eye'} size={18} />
            </button>
          </div>
          {pass && (
            <>
              <StrengthBar password={pass} />
              <span className="muted small">Would take {s.crack} to crack.</span>
            </>
          )}
        </div>
        <div className="field">
          <label htmlFor="s-pass2">Type it again</label>
          <input id="s-pass2" className="input" type={show ? 'text' : 'password'} value={pass2} onChange={(e) => setPass2(e.target.value)} autoComplete="new-password" />
        </div>
        <div className="field">
          <label htmlFor="s-hint">Hint (optional, shown on the lock screen)</label>
          <input id="s-hint" className="input" value={hint} onChange={(e) => setHint(e.target.value)} maxLength={80} />
        </div>
        {error && (
          <span className="error" role="alert">
            {error}
          </span>
        )}
        <button className="btn primary" disabled={busy}>
          {busy ? 'Encrypting…' : 'Create vault'}
        </button>
      </form>
    </main>
  );
}

function Unlock({ onOpen, onReset }: { onOpen: (s: Session, d: AppData) => void; onReset: () => void }) {
  const meta = getMeta();
  const [pass, setPass] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [shake, setShake] = useState(false);
  const [bio] = useState(biometricEnabled);
  const [wait, setWait] = useState(() => Math.max(0, (meta.lockedUntil ?? 0) - Date.now()));
  const [showHint, setShowHint] = useState(false);
  const tried = useRef(false);

  useEffect(() => {
    if (wait <= 0) return;
    const t = setInterval(() => setWait(Math.max(0, (getMeta().lockedUntil ?? 0) - Date.now())), 500);
    return () => clearInterval(t);
  }, [wait]);

  const tryOpen = useCallback(
    async (p: string) => {
      setBusy(true);
      try {
        const { session, data } = await openVault(p);
        noteGoodUnlock();
        onOpen(session, data);
      } catch (e) {
        const msg = (e as Error).message;
        if (msg === 'Wrong password') {
          const w = noteFailedUnlock();
          setWait(w);
          setError('Wrong master password');
        } else setError(msg);
        setShake(true);
        setTimeout(() => setShake(false), 400);
        setPass('');
      } finally {
        setBusy(false);
      }
    },
    [onOpen],
  );

  const biometric = useCallback(async () => {
    setError('');
    try {
      await tryOpen(await unlockWithBiometric());
    } catch (e) {
      const msg = String((e as Error)?.message ?? e);
      if (/no protected credentials|invalidated|21/i.test(msg)) {
        await disableBiometric();
        setError(`${BioName()} changed on this device. Unlock with your master password, then turn ${bioName()} on again in Settings.`);
      } else if (!/cancel/i.test(msg)) setError(`${BioName()} not recognised. Use your master password.`);
    }
  }, [tryOpen]);

  useEffect(() => {
    if (bio && !tried.current) {
      tried.current = true;
      biometric();
    }
  }, [bio, biometric]);

  const forgot = async () => {
    if (
      !(await ask(
        "Your vault is encrypted with your master password, so nobody (including us) can open or reset it without it. You can erase this vault and start again, or restore an older backup if you remember that backup's password.",
        { ok: 'Erase vault' },
      ))
    )
      return;
    if (!(await ask('This permanently deletes every item in the vault on this device. Are you sure?', { ok: 'Yes, erase everything' }))) return;
    wipeVault();
    await disableBiometric();
    onReset();
  };

  return (
    <main className="lock">
      <div className="lock-top" style={{ paddingTop: 40 }}>
        <Logo />
        <h1 className="lock-title">RecKip Pass</h1>
        <p className="lock-sub">Your vault is locked and encrypted on this device.</p>
      </div>
      {bio && (
        <div className="bio-wrap">
          <button className="bio-btn" onClick={biometric} aria-label={`Unlock with ${bioName()}`} disabled={busy || wait > 0}>
            <Icon name={bioName() === 'Face ID' ? 'face' : 'finger'} size={52} stroke={1.5} />
          </button>
          <span className="muted">Tap to unlock with {bioName()}</span>
        </div>
      )}
      <form
        className={`stack ${shake ? 'shake' : ''}`}
        style={{ width: '100%', marginTop: 'auto' }}
        onSubmit={(e) => {
          e.preventDefault();
          if (pass && !busy && wait <= 0) tryOpen(pass);
        }}
      >
        <div className="field">
          <label htmlFor="u-pass">Master password</label>
          <div className="input-wrap">
            <input
              id="u-pass"
              className="input"
              type={show ? 'text' : 'password'}
              value={pass}
              onChange={(e) => {
                setPass(e.target.value);
                setError('');
              }}
              autoComplete="current-password"
              autoFocus={!bio}
              disabled={wait > 0}
            />
            <button type="button" className="btn-icon in" onClick={() => setShow(!show)} aria-label={show ? 'Hide password' : 'Show password'}>
              <Icon name={show ? 'eyeOff' : 'eye'} size={18} />
            </button>
          </div>
        </div>
        {error && (
          <span className="error" role="alert">
            {error}
          </span>
        )}
        {wait > 0 && (
          <span className="error" role="status">
            Too many wrong tries. Try again in {Math.ceil(wait / 1000)}s.
          </span>
        )}
        <button className="btn primary" disabled={busy || !pass || wait > 0}>
          {busy ? 'Unlocking…' : 'Unlock vault'}
        </button>
        <div className="row-between">
          {meta.hint ? (
            <button type="button" className="link-btn" onClick={() => setShowHint(!showHint)}>
              {showHint ? `Hint: ${meta.hint}` : 'Show hint'}
            </button>
          ) : (
            <span />
          )}
          <button type="button" className="link-btn" onClick={forgot}>
            Forgot password?
          </button>
        </div>
      </form>
      <p className="lock-foot">
        <Icon name="lock" size={14} /> Zero-knowledge · AES-256 · encrypted on your device
      </p>
    </main>
  );
}
