import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Image, Platform, Pressable, View } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { FileIcon } from '@/components/Files';
import { Btn, Chip, ConfirmBtn, Empty, Field, Muted, Row, Screen, Section, T } from '@/components/ui';
import { deleteFile, moveItem, openFile, renameItem, useFileUploads, usePreview } from '@/lib/fileStore';
import { baseName, fmtSize, KIND_INFO, kindOfFile, moveTargets, whereText } from '@/lib/files';
import { fmtDay } from '@/lib/dates';
import { selectFiles, useStore } from '@/lib/store';
import { useTheme } from '@/theme';

const web = Platform.OS === 'web';

/** One file (v1.42.0): open it, download it (website), rename, move to a folder, delete. Pictures show a preview. */
export default function FilePage() {
  const t = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const f = useStore((s) => (id ? s.files?.[id] : undefined));
  const all = useStore(useShallow(selectFiles));
  const local = useFileUploads((s) => (id ? s.pending[id] : undefined));
  const [name, setName] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [moving, setMoving] = useState(false);
  useEffect(() => { if (f) setName(baseName(f.name) === f.name ? f.name : baseName(f.name)); }, [f?.name]);
  const image = !!f && f.kind === 'file' && kindOfFile(f) === 'image' && (Platform.OS === 'ios' || !['heic', 'heif'].includes(f.ext ?? ''));
  const remote = usePreview(f, image && !local);
  const preview = image ? (local ? { uri: local } : remote) : null;

  if (!f || f.deleted || f.kind !== 'file') {
    return <Screen title="Not found" back><Empty text="This file isn't kept any more." /></Screen>;
  }
  const k = KIND_INFO[kindOfFile(f)];
  const where = whereText(all, f.parent ?? null);

  const open = async (download = false) => {
    setBusy(true);
    setMsg(download ? 'Getting it ready…' : 'Opening…');
    const err = await openFile(f, download);
    setBusy(false);
    setMsg(err);
  };
  const saveName = () => { if (name.trim()) renameItem(f, name); };

  return (
    <Screen eyebrow={where} title={f.name} back
      sub={[f.ext && k.word === 'File' ? f.ext.toUpperCase() : k.word, fmtSize(f.size), `added ${fmtDay(new Date(f.createdAt).toISOString().slice(0, 10))}`].join(' · ')}>
      {preview ? (
        <Pressable onPress={() => void open()} accessibilityRole="imagebutton" accessibilityLabel={`Open ${f.name}`}>
          <Image source={preview} resizeMode="contain" style={{ width: '100%', height: 320, borderRadius: 14, backgroundColor: t.block }} />
        </Pressable>
      ) : (
        <View style={{ alignItems: 'center', paddingVertical: 18, backgroundColor: t.block, borderRadius: 14 }}>
          <FileIcon f={f} size={72} />
        </View>
      )}

      <View style={{ gap: 8 }}>
        <Row wrap style={{ gap: 8 }}>
          <Btn icon="open-outline" label="Open" onPress={() => void open()} disabled={busy} />
          {web ? <Btn kind="ghost" icon="download-outline" label="Download" onPress={() => void open(true)} disabled={busy || f.uploaded === false} /> : null}
          <Btn kind="ghost" icon="folder-open-outline" label="Move" onPress={() => setMoving((x) => !x)} />
        </Row>
        {msg ? <Muted>{msg}</Muted> : !web ? <Muted>{Platform.OS === 'ios' ? 'Open shows it with the share button, to send it on or save it to the Files app.' : 'Open shows it in the app your phone uses for this kind of file.'}</Muted>
          : f.drive ? <Muted>Open and Download use Google Drive, so this browser needs to be signed in to that Google account.</Muted> : null}
        {f.drive ? <Muted>Kept in your Google Drive, in the Buddy folder.</Muted> : null}
        {f.uploaded === false ? <T v="small" c="ink2">{local ? 'Still uploading from this phone. It finishes by itself, also later when you\'re back online.' : 'Still uploading from the device it was added on.'}</T> : null}
      </View>

      {moving ? (
        <Section label="Move to" gap={8}>
          <Row wrap style={{ gap: 8 }}>
            {moveTargets(all, f).map((x) => (
              <Chip key={x.id ?? 'top'} label={x.label} onPress={() => { moveItem(f, x.id); setMoving(false); setMsg(`Moved to ${x.id ? x.label : 'the top of Files'}.`); }} />
            ))}
          </Row>
          {moveTargets(all, f).length <= 1 ? <Muted>Make a folder on the Files page to sort files into it.</Muted> : null}
        </Section>
      ) : null}

      <Section label="Name" gap={6}>
        <Row>
          <View style={{ flex: 1 }}>
            <Field value={name} onChangeText={setName} onBlur={saveName} onSubmitEditing={saveName} returnKeyType="done" accessibilityLabel="File name" placeholder="Name" />
          </View>
          {f.ext ? <T v="small" c="mute">{`.${f.ext}`}</T> : null}
        </Row>
      </Section>

      <View style={{ alignItems: 'flex-start', gap: 6 }}>
        <ConfirmBtn label="Delete file" a11y={`Delete ${f.name}`} onConfirm={() => { void deleteFile(f); router.back(); }} />
        <Muted>{f.drive ? 'Deleting takes it out of Buddy on every device and moves it to the bin in Google Drive, which empties after 30 days.' : 'Deleting takes it out of your storage on every device. It can\'t be brought back.'}</Muted>
      </View>
    </Screen>
  );
}
