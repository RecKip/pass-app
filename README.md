# PassKey Vault — Password Manager (web + Android + iPhone)

One React + TypeScript codebase that runs as a website (installable as a PWA) and as Android and iPhone apps via Capacitor. Same setup as Ledgerly.

## Features
- **Encrypted vault**: one master password (min. 10 characters, strength-checked) protects everything. AES-256-GCM, key from PBKDF2-SHA256 with 600,000 rounds and a random salt. The key exists only in memory while unlocked; nothing readable is ever stored or sent.
- **Unlock**: master password, or Face ID / fingerprint on phones (password kept in the iOS Keychain / Android Keystore, tied to the current biometrics). Wrong tries slow down after 5 attempts. Optional lock-screen hint.
- **Auto-lock** when the app is in the background or idle (immediately, 1, 5, 15 or 60 minutes). **Clipboard auto-clear** after copying a password or code.
- **Item types**: logins (username, password, several websites, 2FA key, extra fields), payment cards, secure notes, Wi-Fi, identities. Favorites, search, A–Z list, recently used.
- **Sections** (Personal, Banks, Work, Company, Clients…): one-tap suggestions, icon and colour, **sub-sections** one level deep (e.g. Clients → one per client), drag / keyboard / move up-down reordering, **show / hide** (hidden sections leave your lists but search and Security check still include them), archive, delete (items kept). The vault can be viewed **By section** (collapsible groups, remembered) or **A–Z**.
- **Archive**: archive a whole section or a single item. Archived things are hidden from the vault, search and security check, listed on the Archive screen, and restored with one tap.
- **Subscriptions**: price, currency, billing cycle (weekly / monthly / 3-monthly / yearly), next renewal (rolls forward automatically), start date, status (active, trial, paused, cancelled), auto-renew, linked payment card, plus the login. A Subscriptions screen with monthly and yearly totals per currency, renewals in the next 30 days, and sorting; a reminder in the vault before each renewal.
- **Profile**: name, nickname, photo, email, phone, company, job title, date of birth, website, city, country, address (all inside the encrypted vault). Vault summary, and "save my details as an identity item".
- **Backup**: last backup date and count, save encrypted backup, restore / merge a backup, and a weekly / monthly / 3-monthly reminder shown in the vault.
- **Two-factor codes (TOTP)**: paste a site's setup key or `otpauth://` link and the 6-digit code shows with a countdown. Tested against the RFC 4226 / 6238 test vectors (SHA-1, SHA-256, SHA-512).
- **Generator**: random (8–64 chars, character sets, avoid look-alikes), passphrase (EFF 7,776-word list) or PIN. Uses the crypto random source with rejection sampling. Shows strength in bits and crack time. Last 20 kept (encrypted).
- **Security check**: score, breached (Have I Been Pwned, k-anonymity: only 5 characters of the SHA-1 hash leave the device), reused, weak, over a year old, logins without 2FA.
- **Password history**: the last 10 passwords of each login.
- **Import**: LastPass CSV (including cards, Wi-Fi and secure notes), Chrome / Edge / Brave, Apple Passwords / Safari, Firefox, Bitwarden, 1Password. Skips duplicates.
- **Backup**: encrypted backup file (opens only with the master password) and restore; plain CSV export behind a password check.
- **Layouts**: phone (bottom tabs) and web (sidebar + list + detail). Light, dark or automatic theme.
- Android hides the app from screenshots and the recent-apps preview (FLAG_SECURE). The website ships a strict Content Security Policy.

## Not in this version yet
- **Autofill** in other apps and browsers (Android Autofill service, iOS AutoFill credential provider extension, browser extension). These need native code and are the next big piece.
- **Storing passkeys** (the passwordless sign-in): needs the same native credential-provider work as autofill.
- **Sharing** items with other people.

## Firebase (own project)

PassKey Vault has its **own Firebase projects in the RecKip Google Cloud org**: `reckip-pass-prod` ([console](https://console.firebase.google.com/project/reckip-pass-prod)), used by the app, and `reckip-pass-dev` for testing. They are kept separate from the other RecKip apps so each can be managed, billed and handed over on its own. Free Spark plan. The old personal project `passkey-vault-dc071` is no longer used.

| What | Where |
|---|---|
| Sign-in (email/password, Google) | Firebase Authentication |
| Encrypted vault for sync | Firestore `users/{uid}` + `users/{uid}/chunks/{n}` |
| Google Drive backups | the Drive app folder, files named `passkeyvault-backup-*` |
| Website contact form | Firestore `feedback` |

Firestore location: `nam5` (United States). The vault is encrypted on the device with the master password before upload; the account alone can't open it. Sync merges item by item (`src/cloud/merge.ts`), and if another device changed the master password, this device asks for it once.

### Setup (done)
1. **Firestore rules** (published; also in `firestore.rules`):
```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    // Each user reads and writes only their own encrypted vault.
    match /users/{uid} {
      allow read, write: if request.auth != null && request.auth.uid == uid;
      match /chunks/{chunk} {
        allow read, write: if request.auth != null && request.auth.uid == uid;
      }
    }
    // Website contact form: anyone can send, nobody can read from outside the console.
    match /feedback/{id} {
      allow create: if request.resource.data.keys().hasOnly(['kind', 'name', 'email', 'message', 'source', 'createdAt'])
        && request.resource.data.kind in ['feedback', 'idea', 'problem', 'question']
        && request.resource.data.message is string
        && request.resource.data.message.size() > 0 && request.resource.data.message.size() <= 2000
        && request.resource.data.name is string && request.resource.data.name.size() <= 100
        && request.resource.data.email is string && request.resource.data.email.size() <= 200
        && request.resource.data.source == 'website'
        && request.resource.data.createdAt is timestamp;
      allow read, update, delete: if false;
    }
    match /{document=**} { allow read, write: if false; }
  }
}
```
2. **Authentication**: Email/Password and Google providers enabled; `reckip.github.io` added to authorized domains. Google Drive API enabled in the Cloud project for backups.
3. **Android app** `com.reckip.pass` registered (SHA-256 too) with SHA-1 `B9:E1:C0:75:D8:CC:59:DE:50:37:9A:AA:F5:83:49:B3:81:3B:A5:CA` (the committed test key); `android/app/google-services.json` is in the repo.
4. **iPhone**: app `com.reckip.pass` registered. The Firebase sign-in plugin is added on iOS once `GoogleService-Info.plist` is in place; email sign-in works in the meantime.

Read contact form messages in Firestore Database → `feedback`.

## Run locally
```bash
npm install
npm run dev      # http://localhost:5173
npm test         # crypto, 2FA codes, generator, strength, CSV import
```

## Builds (GitHub Actions, on every push to `main`)
- **Android**: `.github/workflows/android-apk.yml` builds a test APK and publishes it as a GitHub Release (open the release on your phone, download, install). It's signed with the committed test key so every new build installs over the old one and keeps your vault. Use your own private key for the Play Store.
- **iPhone**: `.github/workflows/ios.yml` builds an unsigned `.ipa` (install with Sideloadly / AltStore, or set up signing for TestFlight).
- **Website**: `.github/workflows/pages.yml` deploys the landing page in `site/` to the root of GitHub Pages and the web app to `/app/` (same layout as Ledgerly):
  - Website: https://fahadrazacc.github.io/passkeyvault-app/
  - Web app: https://fahadrazacc.github.io/passkeyvault-app/app/
  - Latest APK: https://github.com/fahadrazacc/passkeyvault-app/releases/latest/download/PassKeyVault-debug.apk

   One-time setup: repo **Settings → Pages → Source: GitHub Actions**. Must be served over HTTPS.

## Code map
- `src/vault.ts` – encryption, storage, backups, wrong-try slow-down
- `src/totp.ts` – two-factor codes; `src/generator.ts` – generator; `src/strength.ts` – strength estimate
- `src/security.ts` – security report and breach check; `src/importer.ts` – CSV import/export
- `src/platform.ts` – clipboard, Face ID / fingerprint, saving files on phones
- `src/cloud/` – Firebase sign-in, encrypted sync, merge, Google Drive backups 
- `src/store.tsx` – app state, encrypted save on every change, auto-lock
- `src/screens/` – Lock, Vault, ItemDetail, EditItem, Folders (Sections + Archive), Subscriptions, Profile, Generator, Security, Settings, Import
- `src/sections.ts` – section order, sub-sections, show / hide; `src/subscriptions.ts` – renewal dates, totals, reminders
- `src/backup.ts` – saving backups and the reminder; `src/utils.ts` – folders, archive helpers, upgrading older vaults
- `site/` – landing page, privacy page and screenshots

Passphrase word list: [EFF large wordlist](https://www.eff.org/dice), CC BY 3.0.
