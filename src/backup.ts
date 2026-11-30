// Encrypted backup: shared by Profile and Settings.
import type { AppData } from './types';
import { exportBackup } from './vault';
import { saveFile, stamp } from './platform';

export async function saveBackup(update: (fn: (d: AppData) => AppData) => void) {
  const text = exportBackup();
  if (!text) throw new Error('Nothing to back up yet');
  await saveFile(`passkeyvault-backup-${stamp()}.json`, text);
  update((d) => ({ ...d, backup: { ...d.backup, lastAt: Date.now(), count: (d.backup.count ?? 0) + 1 } }));
}

export type BackupState = 'ok' | 'due' | 'never';

/** Whether to nudge for a backup: never backed up with a few items in the vault, or older than the reminder. */
export function backupState(d: AppData, now = Date.now()): BackupState {
  if (!d.backup.lastAt) return d.items.length >= 5 ? 'never' : 'ok';
  if (d.backup.remindDays > 0 && now - d.backup.lastAt > d.backup.remindDays * 86_400_000) return 'due';
  return 'ok';
}
