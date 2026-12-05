// Quick checks for the security-critical helpers. Run with `npm test`.
import assert from 'node:assert/strict';
import { hotp, parseTotp, totpNow, base32Decode } from '../src/totp';
import { generate, randomPassword, passphrase, randInt } from '../src/generator';
import { DEFAULT_GEN } from '../src/generator';
import { estimate } from '../src/strength';
import { importCsv, parseCsv } from '../src/importer';
import { WORDS } from '../src/wordlist';

let n = 0;
const ok = (name: string) => console.log(`  ✓ ${name}`, ++n);

// RFC 4226 appendix D test vectors (secret "12345678901234567890")
const secret = new TextEncoder().encode('12345678901234567890');
const rfc4226 = ['755224', '287082', '359152', '969429', '338314', '254676', '287922', '162583', '399871', '520489'];
for (let i = 0; i < 10; i++) assert.equal(await hotp({ secret, digits: 6, algorithm: 'SHA-1' }, i), rfc4226[i]);
ok('HOTP matches RFC 4226 vectors');

// RFC 6238 appendix B (SHA-1, 8 digits)
const t = [[59, '94287082'], [1111111109, '07081804'], [1111111111, '14050471'], [1234567890, '89005924'], [2000000000, '69279037']] as const;
for (const [sec, code] of t) assert.equal((await totpNow({ secret, digits: 8, period: 30, algorithm: 'SHA-1' }, sec * 1000)).code, code);
// SHA-256 / SHA-512 vectors use longer seeds
const s256 = new TextEncoder().encode('12345678901234567890123456789012');
const s512 = new TextEncoder().encode('1234567890123456789012345678901234567890123456789012345678901234');
assert.equal((await totpNow({ secret: s256, digits: 8, period: 30, algorithm: 'SHA-256' }, 59000)).code, '46119246');
assert.equal((await totpNow({ secret: s512, digits: 8, period: 30, algorithm: 'SHA-512' }, 59000)).code, '90693936');
ok('TOTP matches RFC 6238 vectors (SHA-1/256/512)');

assert.deepEqual([...base32Decode('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ')], [...secret]);
const spec = parseTotp('otpauth://totp/GitHub:fahad%40example.com?secret=GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ&issuer=GitHub&digits=6&period=30');
assert.equal(spec.issuer, 'GitHub');
assert.equal(spec.account, 'fahad@example.com');
assert.throws(() => parseTotp('not a key!'));
ok('base32 + otpauth parsing');

for (let i = 0; i < 200; i++) {
  const p = randomPassword({ ...DEFAULT_GEN, length: 16 });
  assert.equal(p.length, 16);
  assert.match(p, /[A-Z]/);
  assert.match(p, /[a-z]/);
  assert.match(p, /\d/);
  assert.match(p, /[^A-Za-z0-9]/);
}
assert.doesNotMatch(randomPassword({ ...DEFAULT_GEN, length: 64, avoidAmbiguous: true }), /[Il1O0o]/);
// Some EFF words contain '-', so count words with a separator that never appears in the list.
for (let i = 0; i < 200; i++) assert.equal(passphrase({ ...DEFAULT_GEN, words: 5, separator: '|', includeNumber: false }).split('|').length, 5);
assert.ok(WORDS.every((w) => !w.includes('|')));
assert.match(generate({ ...DEFAULT_GEN, mode: 'pin', pinLength: 6 }), /^\d{6}$/);
const counts = new Array(10).fill(0);
for (let i = 0; i < 20000; i++) counts[randInt(10)]++;
assert.ok(counts.every((c) => c > 1700 && c < 2300), 'randInt is roughly uniform');
assert.equal(WORDS.length, 7776);
ok('generator: all character sets, look-alikes, passphrase, PIN, uniform');

assert.ok(estimate('password').level === 0);
assert.ok(estimate('Pakistan123').level <= 1);
assert.ok(estimate('qwerty2024!').level <= 1);
assert.ok(estimate('Correct-Horse-Battery-Staple-42').level >= 3);
assert.ok(estimate('vK7#9qLm$Tz24wRx!').level === 4);
ok('strength estimates');

assert.deepEqual(parseCsv('a,b\n"x, ""y""","line1\nline2"\n'), [['a', 'b'], ['x, "y"', 'line1\nline2']]);
const lp = `url,username,password,totp,extra,name,grouping,fav
https://github.com/login,fahad@integrow.com,s3cret!,JBSWY3DPEHPK3PXP,,GitHub,Work,1
http://sn,,,,"NoteType:Credit Card
Name on Card:Fahad Raza
Type:
Number:4111111111111111
Security Code:123
Start Date:,
Expiration Date:January,2029
Notes:",Visa,Banking,0
http://sn,,,,My secret note text,Note A,,0
`;
const r = importCsv(lp, 1);
assert.equal(r.source, 'LastPass');
assert.equal(r.items.length, 3);
assert.equal(r.items[0].type, 'login');
assert.equal(r.items[0].folder, 'Work');
assert.equal(r.items[0].favorite, true);
assert.equal(r.items[0].totp, 'JBSWY3DPEHPK3PXP');
assert.equal(r.items[1].type, 'card');
assert.equal(r.items[1].cardNumber, '4111111111111111');
assert.equal(r.items[1].expiry, '01/29');
assert.equal(r.items[2].type, 'note');
const chrome = importCsv('name,url,username,password,note\nexample.com,https://example.com/,me,pw1,\n');
assert.equal(chrome.items[0].title, 'example.com');
assert.equal(chrome.items[0].password, 'pw1');
ok('CSV import: LastPass logins, cards, notes; Chrome format');

const { createVault, openVault, checkPassword, exportBackup, openBackup, changePassword } = await import('../src/vault');
const { emptyData } = await import('../src/utils');
const d = emptyData('Fahad');
d.items.push({ id: 'a', type: 'login', title: 'Test', password: 'hunter2', createdAt: 1, updatedAt: 1 });
await createVault('correct horse battery', d);
assert.equal((await openVault('correct horse battery')).data.items[0].password, 'hunter2');
assert.equal(await checkPassword('wrong password'), false);
const bk = exportBackup()!;
assert.ok(!bk.includes('hunter2'), 'backup is encrypted');
assert.equal((await openBackup(bk, 'correct horse battery')).data.profile.fullName, 'Fahad');
assert.equal(JSON.parse(bk).app, 'reckip-pass');
// Backups made before the rename to RecKip Pass say "app": "passkey" and must still open.
const oldBk = JSON.stringify({ ...JSON.parse(bk), app: 'passkey' });
assert.equal((await openBackup(oldBk, 'correct horse battery')).data.profile.fullName, 'Fahad');
await assert.rejects(openBackup(JSON.stringify({ ...JSON.parse(bk), app: 'other' }), 'correct horse battery'));
await changePassword('new master pass 99', d);
assert.equal(await checkPassword('correct horse battery'), false);
assert.equal(await checkPassword('new master pass 99'), true);
ok('vault: encrypt, unlock, wrong password, encrypted backup (new and pre-rename format), change password');

{
  const { normalize, activeItems, attachFolders } = await import('../src/utils');
  const { report } = await import('../src/security');
  const { backupState } = await import('../src/backup');
  // A vault saved by v0.1: folders were plain names, the name lived in settings.
  const old = {
    v: 1,
    items: [
      { id: '1', type: 'login', title: 'A', password: 'x1', folder: 'Work', createdAt: 5, updatedAt: 5 },
      { id: '2', type: 'login', title: 'B', password: 'x1', folder: 'Shopping', createdAt: 6, updatedAt: 6 },
      { id: '3', type: 'note', title: 'C', notes: 'n', createdAt: 7, updatedAt: 7 },
    ],
    folders: ['Work'],
    settings: { name: 'Fahad Raza', autoLockMin: 5 },
  } as never;
  const d = normalize(old);
  assert.deepEqual(d.folders.map((f) => f.name), ['Work', 'Shopping']);
  assert.equal(d.items[0].folderId, d.folders[0].id);
  assert.equal(d.items[1].folderId, d.folders[1].id);
  assert.equal(d.items[0].folder, undefined);
  assert.equal(d.profile.fullName, 'Fahad Raza');
  assert.equal(d.settings.autoLockMin, 5);
  assert.equal(d.createdAt, 5);
  assert.deepEqual(normalize(d), d, 'normalizing twice changes nothing');
  ok('upgrade from v0.1 vault: folders, profile name');

  assert.equal(report(d).reusedCount, 2);
  const archivedFolder = { ...d, folders: d.folders.map((f, i) => (i === 1 ? { ...f, archived: true } : f)) };
  assert.equal(activeItems(archivedFolder).length, 2);
  assert.equal(report(archivedFolder).reusedCount, 0, 'archived folder items are left out of the security check');
  const archivedItem = { ...d, items: d.items.map((i) => (i.id === '1' ? { ...i, archived: true } : i)) };
  assert.equal(activeItems(archivedItem).length, 2);
  const [fs, items] = attachFolders(d.folders, [{ id: '9', type: 'login', title: 'Z', folder: 'work', createdAt: 1, updatedAt: 1 }]);
  assert.equal(fs.length, 2, 'import reuses an existing folder, case-insensitive');
  assert.equal(items[0].folderId, d.folders[0].id);
  ok('archive hides items and folders; import maps folder names');

  const many = { ...d, items: Array.from({ length: 6 }, (_, i) => ({ ...d.items[0], id: String(i) })) };
  assert.equal(backupState(many), 'never');
  assert.equal(backupState({ ...many, backup: { lastAt: Date.now() - 40 * 86400000, remindDays: 30, count: 1 } }), 'due');
  assert.equal(backupState({ ...many, backup: { lastAt: Date.now() - 40 * 86400000, remindDays: 0, count: 1 } }), 'ok');
  assert.equal(backupState(d), 'ok', 'no nudge for a nearly empty vault');
  ok('backup reminder');
}

{
  const S = await import('../src/subscriptions');
  const { normalize, emptyData } = await import('../src/utils');
  const day = (s: string) => S.parseDay(s)!;
  // Month ends clamp, and stay on the original day where possible.
  assert.equal(S.toDay(S.addCycle(day('2026-01-31'), 'monthly')), '2026-02-28');
  assert.equal(S.toDay(S.addCycle(day('2026-01-31'), 'monthly', 2)), '2026-03-31');
  assert.equal(S.toDay(S.addCycle(day('2024-02-29'), 'yearly')), '2025-02-28');
  assert.equal(S.toDay(S.addCycle(day('2026-11-30'), 'quarterly')), '2027-02-28');
  assert.equal(S.toDay(S.addCycle(day('2026-12-29'), 'weekly')), '2027-01-05');
  const now = day('2026-12-01').getTime() + 10 * 3600_000;
  const base = { id: 's', type: 'subscription' as const, title: 'Netflix', createdAt: 1, updatedAt: 1 };
  // A past renewal date rolls forward to the next one on or after today.
  assert.equal(S.toDay(S.nextRenewal({ ...base, cycle: 'monthly', nextRenewal: '2026-09-15' }, now)!), '2026-12-15');
  assert.equal(S.toDay(S.nextRenewal({ ...base, cycle: 'monthly', nextRenewal: '2026-12-01' }, now)!), '2026-12-01');
  assert.equal(S.daysUntil(day('2026-12-04'), now), 3);
  // Cancelled ones don't roll forward.
  assert.equal(S.toDay(S.nextRenewal({ ...base, cycle: 'monthly', nextRenewal: '2026-09-15', subStatus: 'cancelled' }, now)!), '2026-09-15');

  const d = emptyData();
  d.items = [
    { ...base, id: 'a', amount: 15.99, currency: 'USD', cycle: 'monthly', nextRenewal: '2026-12-03', remindDays: 3 },
    { ...base, id: 'b', title: 'Domain', amount: 120, currency: 'USD', cycle: 'yearly', nextRenewal: '2027-06-01' },
    { ...base, id: 'c', title: 'Jazz', amount: 1200, currency: 'PKR', cycle: 'monthly', nextRenewal: '2026-12-20', remindDays: 0 },
    { ...base, id: 'd', title: 'Old', amount: 50, currency: 'USD', cycle: 'monthly', subStatus: 'cancelled', nextRenewal: '2026-12-02' },
    { ...base, id: 'e', title: 'Weekly', amount: 12, currency: 'USD', cycle: 'weekly', nextRenewal: '2026-12-02', archived: true },
  ];
  const t = Object.fromEntries(S.totals(d));
  assert.equal(t.USD.count, 2, 'cancelled and archived are left out');
  assert.equal(Math.round(t.USD.monthly * 100) / 100, 25.99);
  assert.equal(Math.round(t.USD.yearly * 100) / 100, 311.88);
  assert.equal(t.PKR.monthly, 1200);
  assert.deepEqual(S.upcoming(d, 30, now).map((x) => x.item.id), ['a', 'c']);
  assert.deepEqual(S.dueReminders(d, now).map((x) => x.item.id), ['a'], 'remindDays 0 never nags');
  ok('subscriptions: renewal dates, totals per currency, reminders');

  const X = await import('../src/sections');
  let folders = normalize({ folders: [] }).folders;
  let r = X.addSection(folders, 'Personal');
  folders = r[0];
  r = X.addSection(folders, 'Clients');
  folders = r[0];
  const clients = r[1];
  folders = X.addSection(folders, 'Work')[0];
  folders = X.addSection(folders, 'Acme', { parentId: clients.id })[0];
  folders = X.addSection(folders, 'Globex', { parentId: clients.id })[0];
  const names = (fs: typeof folders) => fs.map((f) => (f.parentId ? '  ' : '') + f.name);
  assert.deepEqual(names(folders), ['Personal', 'Clients', '  Acme', '  Globex', 'Work']);
  const ids = (n: string) => folders.find((f) => f.name === n)!.id;
  // Reordering top-level sections carries their sub-sections along.
  folders = X.orderTop(folders, [ids('Clients'), ids('Work'), ids('Personal')]);
  assert.deepEqual(names(folders), ['Clients', '  Acme', '  Globex', 'Work', 'Personal']);
  folders = X.moveChild(folders, ids('Globex'), -1);
  assert.deepEqual(names(folders), ['Clients', '  Globex', '  Acme', 'Work', 'Personal']);
  // Moving a section under a parent.
  folders = X.placeSection(folders, { ...folders.find((f) => f.name === 'Work')!, parentId: ids('Clients') });
  assert.deepEqual(names(folders), ['Clients', '  Globex', '  Acme', '  Work', 'Personal']);
  // Hiding a parent hides its sub-sections; archiving a parent archives its items.
  const dd = { ...emptyData(), folders: folders.map((f) => (f.name === 'Clients' ? { ...f, hidden: true } : f)) };
  const item = { id: 'i', type: 'login' as const, title: 'x', folderId: ids('Acme'), createdAt: 1, updatedAt: 1 };
  assert.equal(X.itemHidden(dd, item), true);
  const { isArchived } = await import('../src/utils');
  assert.equal(isArchived({ folders: folders.map((f) => (f.name === 'Clients' ? { ...f, archived: true } : f)) }, item), true);
  assert.equal(X.sectionPath(dd, dd.folders.find((f) => f.name === 'Acme')), 'Clients › Acme');
  // A sub-section whose parent was deleted becomes top-level when the vault opens.
  const orphan = normalize({ folders: [{ id: 'z', name: 'Lost', color: 'blue', parentId: 'gone', createdAt: 1 }] });
  assert.equal(orphan.folders[0].parentId, undefined);
  ok('sections: order, sub-sections, move, hide, archive, orphans');
}

{
  const { merge, baseOf } = await import('../src/cloud/merge');
  const { emptyData, newFolder } = await import('../src/utils');
  const it = (id: string, title: string, extra = {}) => ({ id, type: 'login' as const, title, createdAt: 1, updatedAt: 1, ...extra });
  const base = emptyData('Fahad');
  const fa = newFolder('Personal', []);
  const fb = newFolder('Clients', [fa]);
  base.items = [it('1', 'GitHub'), it('2', 'Amazon'), it('3', 'Old')];
  base.folders = [fa, fb];
  const b = baseOf(base);
  // Device A edits GitHub, deletes Old, reorders sections. Device B adds Netflix and edits Amazon.
  const A = { ...base, items: [it('1', 'GitHub (work)'), it('2', 'Amazon')], folders: [fb, fa] };
  const B = { ...base, items: [it('1', 'GitHub'), it('2', 'Amazon', { username: 'me' }), it('3', 'Old'), it('4', 'Netflix')], profile: { ...base.profile, email: 'f@x.com' } };
  const m = merge(A, B, b, true);
  assert.deepEqual(m.items.map((i) => i.title).sort(), ['Amazon', 'GitHub (work)', 'Netflix']);
  assert.equal(m.items.find((i) => i.id === '2')!.username, 'me');
  assert.deepEqual(m.folders.map((f) => f.name), ['Clients', 'Personal'], 'the side that reordered wins');
  assert.equal(m.profile.email, 'f@x.com', 'profile edit from the other device');
  // Same item changed on both sides: preferRemote decides.
  const A2 = { ...base, items: [it('1', 'GitHub A'), it('2', 'Amazon'), it('3', 'Old')] };
  const B2 = { ...base, items: [it('1', 'GitHub B'), it('2', 'Amazon'), it('3', 'Old')] };
  assert.equal(merge(A2, B2, b, true).items[0].title, 'GitHub B');
  assert.equal(merge(A2, B2, b, false).items[0].title, 'GitHub A');
  // First join (no base): everything from both sides is kept.
  const fresh = { ...emptyData(), items: [it('9', 'Phone only')] };
  assert.deepEqual(merge(fresh, base, undefined, true).items.map((i) => i.id).sort(), ['1', '2', '3', '9']);
  // Edited on one side, deleted on the other: the edit survives.
  const A3 = { ...base, items: [it('1', 'GitHub'), it('2', 'Amazon')] };
  const B3 = { ...base, items: [it('1', 'GitHub'), it('2', 'Amazon'), it('3', 'Old, edited')] };
  assert.ok(merge(A3, B3, b, false).items.some((i) => i.title === 'Old, edited'));
  ok('sync merge: edits, deletes, adds, section order, profile, conflicts');
}

console.log(`\nAll ${n} groups passed.`);
