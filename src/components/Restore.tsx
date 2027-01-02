// Restore from a backup (v1.80.0), under Settings → Download my stuff: pick the file, see what it would change, put it back, Undo.
import { useState } from 'react';
import { Switch, View } from 'react-native';
import { ymd } from '@/lib/dates';
import { fmtDate } from '@/lib/renewals';
import { pickFiles, readText } from '@/lib/filePick';
import { success, tap } from '@/lib/haptics';
import { applyRestore, countLine, MAX_BACKUP_BYTES, planRestore, readBackup, type Backup, type Tables, type Why } from '@/lib/restore';
import { settle } from '@/lib/settle';
import { today, useStore } from '@/lib/store';
import { syncNow, useSyncStatus } from '@/lib/sync';
import type { Coll, Entities } from '@/lib/types';
import { radius, useTheme } from '@/theme';
import { Btn, Muted, Row, T } from './ui';

type Put = { collection: Coll; data: Entities[Coll] };
const write = (rows: Put[]) => {
  const s = useStore.getState();
  s.mergeRemote(rows);
  // Brought-back records can keep old times, so the next sync sends and fetches everything once; the newest version of each wins.
  s.setSettings({ pushedAt: 0, pulledAt: null });
  void syncNow();
};

export function Restore() {
  const t = useTheme();
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [backup, setBackup] = useState<Backup | null>(null);
  const [gone, setGone] = useState(true);
  const [older, setOlder] = useState(false);
  const [undo, setUndo] = useState<(() => void) | null>(null);
  const status = useSyncStatus((s) => s.status);

  const pick = async () => {
    setMsg(null); setUndo(null);
    try {
      const file = (await pickFiles())[0];
      if (!file) return;
      if (file.size > MAX_BACKUP_BYTES) { setMsg('That file is too big to be a Buddy backup.'); return; }
      setBusy(true);
      const got = readBackup(await readText(file));
      settle();
      if ('problem' in got) { setMsg(got.problem); return; }
      setGone(true); setOlder(false); setBackup(got);
    } catch (e) {
      setMsg(`That file couldn’t be opened: ${e instanceof Error ? e.message : String(e)}`);
    } finally { setBusy(false); }
  };

  if (!backup) {
    return (
      <View style={{ gap: 8 }}>
        <Row wrap>
          <Btn small kind="quiet" icon="cloud-upload-outline" label={busy ? 'Reading…' : 'Restore from a backup'} disabled={busy} onPress={() => void pick()} />
          {undo ? <Btn small kind="quiet" icon="arrow-undo-outline" label="Undo the restore" onPress={() => { undo(); }} /> : null}
        </Row>
        {msg ? <Muted>{msg}</Muted> : null}
      </View>
    );
  }

  const tables = useStore.getState() as unknown as Tables;
  const plan = planRestore(tables, backup);
  const of = (w: Why) => plan.changes.filter((c) => c.why === w);
  const missing = of('missing'), deleted = of('deleted'), changed = of('changed');
  const chosen = [...missing, ...(gone ? deleted : []), ...(older ? changed : [])];
  const close = (say: string | null) => { settle(); setBackup(null); setMsg(say); };
  const go = () => {
    const { writes, undo: back } = applyRestore(tables, chosen, Date.now(), today());
    write(writes);
    success();
    const n = writes.length;
    close(`Done. ${n} ${n === 1 ? 'thing is' : 'things are'} back.`);
    setUndo(() => () => { tap(); write(back(Date.now())); setUndo(null); setMsg('Undone. Everything is as it was.'); });
  };
  const line = (title: string, text: string, on?: boolean, set?: (v: boolean) => void) => (
    <Row style={{ alignItems: 'flex-start', gap: 12 }}>
      <View style={{ flex: 1, gap: 2 }}>
        <T v="bodyMedium">{title}</T>
        <T v="small" c="mute">{text}</T>
      </View>
      {set ? <Switch value={on} onValueChange={(v) => { tap(); set(v); }} accessibilityLabel={title} /> : null}
    </Row>
  );
  return (
    <View style={{ backgroundColor: t.block, borderRadius: radius.l, padding: 16, gap: 14 }}>
      <View style={{ gap: 2 }}>
        <T v="title">{backup.savedAt ? `Backup from ${fmtDate(ymd(new Date(backup.savedAt)), today())}` : 'Your backup'}</T>
        <T v="small" c="mute">{`${backup.rows.length} things in it, ${plan.same} already the same here. Nothing you made since is removed.`}</T>
      </View>
      {status === 'signed-out' ? <T v="small" c="ember">Sign in under Sync first if you can: then anything newer on your other devices wins over this backup.</T> : null}
      {missing.length ? line('Not on this device', countLine(missing)) : null}
      {deleted.length ? line('Deleted since then', `${countLine(deleted)}. Bring them back?`, gone, setGone) : null}
      {changed.length ? line('Changed since then', `${countLine(changed)}. Switch on to go back to how they were; your newer changes to them are replaced.`, older, setOlder) : null}
      {plan.lostFiles ? <Muted>{`${plan.lostFiles} deleted ${plan.lostFiles === 1 ? 'file stays' : 'files stay'} deleted: what was inside is gone.`}</Muted> : null}
      {backup.broken ? <Muted>{`${backup.broken} ${backup.broken === 1 ? 'thing' : 'things'} in the file couldn’t be read and will be skipped.`}</Muted> : null}
      <Row wrap style={{ justifyContent: 'space-between' }}>
        <Btn small kind="quiet" label="Cancel" onPress={() => close(null)} />
        <Btn label={chosen.length ? `Put back ${chosen.length} ${chosen.length === 1 ? 'thing' : 'things'}` : 'Nothing to put back'} icon="checkmark" disabled={!chosen.length} onPress={go} />
      </Row>
    </View>
  );
}
