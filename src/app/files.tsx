import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { AppState, Platform, View } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { FileRow, UploadBar, uploadInto, useUploadNote } from '@/components/Files';
import { Btn, Callout, Chip, ConfirmBtn, Empty, Field, Muted, Progress, Row, Screen, Section, T } from '@/components/ui';
import { DriveStorage } from '@/components/DriveStorage';
import { DRIVE_RETURN } from '@/lib/drive';
import { refreshDrive, useDrive } from '@/lib/driveStore';
import { canScan, fromList } from '@/lib/filePick';
import { deleteFolder, flushFileUploads, newFolder, renameItem, retryUploads, tidyDrive, useFileError, useFileUploads, usePendingCount, useSending, useSendsAlone, useStorageUse } from '@/lib/fileStore';
import { childrenOf, folderPath, totals, usageText } from '@/lib/files';
import { selectFiles, useStore } from '@/lib/store';
import { useSyncStatus } from '@/lib/sync';
import { useTheme } from '@/theme';

const web = Platform.OS === 'web';

/**
 * Files (v1.42.0): Buddy as private cloud storage. Upload any file (PDFs, scans, receipts, office files, pictures),
 * sort them into folders, and open them on any device. The top level shows how much of the free 1 GB is used.
 * `?folder=<id>` shows one folder; on the website files can also be dropped onto the page.
 */
export default function FilesPage() {
  const t = useTheme();
  const { folder: folderParam, drive: returned } = useLocalSearchParams<{ folder?: string; drive?: string }>();
  const all = useStore(useShallow(selectFiles));
  const here = folderParam && all.some((x) => x.id === folderParam && x.kind === 'folder') ? folderParam : null;
  const path = folderPath(all, here);
  const folder = path[path.length - 1];
  const [newest, setNewest] = useState(false);
  const { folders, files } = childrenOf(all, here, newest);
  const tot = totals(all);
  const { busy, note } = useUploadNote();
  const upErr = useFileError((s) => s.error);
  const pending = usePendingCount();
  const sending = useSending((s) => !!s.now);
  const alone = useSendsAlone();
  const originals = useFileUploads((s) => !!s.originals);
  const signedOut = useSyncStatus((s) => s.status === 'signed-out' || s.status === 'off');
  const [again, setAgain] = useState(0);
  const use = useStorageUse(again + tot.files);
  const [naming, setNaming] = useState(false);
  const [folderName, setFolderName] = useState('');
  const [rename, setRename] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);

  // Google Drive: ask on opening, and again on coming back from Google's sign-in page in the browser.
  const driveOn = useDrive((s) => s.connected);
  const driveStale = useDrive((s) => s.needsReconnect);
  useFocusEffect(useCallback(() => {
    const look = () => void refreshDrive().then(() => tidyDrive()).then(() => flushFileUploads());
    look();
    const sub = AppState.addEventListener('change', (state) => { if (state === 'active' && !web) look(); });
    return () => sub.remove();
  }, []));
  useEffect(() => { if (returned) void refreshDrive(); }, [returned]);

  // Website: drop files anywhere on the page while it's open.
  useFocusEffect(useCallback(() => {
    if (!web || typeof window === 'undefined') return;
    const over = (e: DragEvent) => { if (e.dataTransfer?.types?.includes('Files')) { e.preventDefault(); setDragging(true); } };
    const leave = (e: DragEvent) => { if (!e.relatedTarget) setDragging(false); };
    const drop = (e: DragEvent) => {
      if (!e.dataTransfer?.files?.length) return;
      e.preventDefault();
      setDragging(false);
      void uploadInto(here, fromList(e.dataTransfer.files));
    };
    window.addEventListener('dragover', over);
    window.addEventListener('dragleave', leave);
    window.addEventListener('drop', drop);
    return () => { window.removeEventListener('dragover', over); window.removeEventListener('dragleave', leave); window.removeEventListener('drop', drop); };
  }, [here]));

  const makeFolder = () => {
    const id = newFolder(folderName || 'New folder', here);
    setFolderName('');
    setNaming(false);
    router.push({ pathname: '/files', params: { folder: id } });
  };

  const u = use && typeof use === 'object' ? usageText(use.files, use.media) : null;

  return (
    <Screen eyebrow={folder ? path.slice(0, -1).map((x) => x.name).join(' › ') || 'Files' : 'Your private storage'} title={folder ? folder.name : 'Files'} back
      sub={folder ? undefined : tot.files ? `${tot.files} ${tot.files === 1 ? 'file' : 'files'}${tot.folders ? ` in ${tot.folders} ${tot.folders === 1 ? 'folder' : 'folders'}` : ''}`
        : 'PDFs, scans, receipts, documents: kept in your own private storage and open on every device.'}>
      {signedOut ? (
        <Callout icon="lock-closed-outline">
          <T v="small">Files live in your own private storage, so they need you signed in. Sign in under Settings, then add files here.</T>
        </Callout>
      ) : null}

      {returned && DRIVE_RETURN[returned] && (returned !== 'ok' || (driveOn && !driveStale)) ? (
        <Callout icon={returned === 'ok' ? 'checkmark-circle-outline' : 'alert-circle-outline'}>
          <T v="small">{DRIVE_RETURN[returned]}</T>
        </Callout>
      ) : null}

      {path.length ? (
        <Row wrap style={{ gap: 6 }}>
          <Chip label="Files" onPress={() => router.replace('/files')} />
          {path.slice(0, -1).map((p) => <Chip key={p.id} label={p.name} onPress={() => router.replace({ pathname: '/files', params: { folder: p.id } })} />)}
        </Row>
      ) : null}

      <View style={{ gap: 10 }}>
        <Row wrap style={{ gap: 8 }}>
          <Btn icon="cloud-upload-outline" label={web ? 'Upload files' : 'Add a file'} onPress={() => void uploadInto(here, 'file')} disabled={busy || signedOut} />
          {canScan ? <Btn kind="ghost" icon="scan-outline" label="Scan" a11y="Scan a document with the camera" onPress={() => void uploadInto(here, 'camera')} disabled={busy || signedOut} /> : null}
          {canScan ? <Btn kind="ghost" icon="images-outline" label="Photos and videos" a11y="Add photos and videos from your library" onPress={() => void uploadInto(here, 'library')} disabled={busy || signedOut} /> : null}
          <Btn kind="ghost" icon="folder-open-outline" label="New folder" onPress={() => setNaming((x) => !x)} />
        </Row>
        {canScan ? (
          <Row wrap style={{ gap: 6, alignItems: 'center' }}>
            <T v="small" c="mute">Send photos as</T>
            <Chip label="Smaller copies" active={!originals} onPress={() => useFileUploads.setState({ originals: false })} />
            <Chip label="Originals" active={originals} onPress={() => useFileUploads.setState({ originals: true })} />
          </Row>
        ) : null}
        {naming ? (
          <Row>
            <View style={{ flex: 1 }}>
              <Field value={folderName} onChangeText={setFolderName} onSubmitEditing={makeFolder} returnKeyType="done" autoFocus
                placeholder="Folder name: Receipts, Car, Taxes…" accessibilityLabel="New folder name" />
            </View>
            <Btn label="Make" onPress={makeFolder} />
          </Row>
        ) : null}
        {busy || note ? <Muted>{note}</Muted> : null}
        <UploadBar />
        {pending ? <Muted>{`${pending} ${pending === 1 ? 'file is' : 'files are'} still uploading from this phone.${upErr ? ` ${upErr}` : alone ? (Platform.OS === 'ios'
          ? ' Your iPhone sends them by itself, so you can leave Buddy or lock the phone. Just don\'t swipe Buddy away in the app switcher: that pauses it until you open him again.'
          : ' Your phone sends them by itself, so you can leave Buddy or lock the phone. A small notification shows how far it is.') : ' Keep Buddy open for big ones. If it\'s interrupted, it carries on by itself later.'}`}</Muted>
          : upErr && !note ? <Muted>{upErr}</Muted> : web && sending ? <Muted>Keep this tab open until it's done.</Muted> : null}
        {pending && upErr && !sending ? <Row><Btn small kind="ghost" icon="refresh" label="Try again" a11y="Try the upload again" onPress={retryUploads} /></Row> : null}
        {web && !signedOut ? (
          <View style={{ borderWidth: 1.5, borderStyle: 'dashed', borderColor: dragging ? t.ember : t.field, borderRadius: 14, paddingVertical: dragging ? 26 : 12, alignItems: 'center',
            backgroundColor: dragging ? `${t.ember}14` : 'transparent' }}>
            <T v="small" c={dragging ? 'ink' : 'mute'}>{dragging ? `Drop to add to ${folder ? folder.name : 'Files'}` : 'Or drop files anywhere on this page'}</T>
          </View>
        ) : null}
      </View>

      {folders.length ? (
        <Section label="Folders" gap={0}>
          {folders.map((f, i) => <FileRow key={f.id} f={f} last={i === folders.length - 1} />)}
        </Section>
      ) : null}

      <Section label={folders.length ? 'Files' : folder ? 'In this folder' : 'Files'} gap={0}
        right={files.length > 1 ? <Btn small kind="quiet" icon="swap-vertical" label={newest ? 'Newest first' : 'By name'} a11y="Change the order" onPress={() => setNewest((x) => !x)} /> : undefined}>
        {files.length ? files.map((f, i) => <FileRow key={f.id} f={f} last={i === files.length - 1} />)
          : <Empty text={folder ? (folders.length ? 'No files here, only folders.' : 'Nothing in this folder yet. Add a file, or move one here from its page.')
            : tot.files ? 'No files at the top: they\'re all in folders.' : 'Nothing yet. Add a file, or make folders first (Receipts, Car, Taxes, Home).'} />}
      </Section>

      {folder ? (
        <Section label="This folder" gap={10}>
          {rename !== null ? (
            <Row>
              <View style={{ flex: 1 }}>
                <Field value={rename} onChangeText={setRename} autoFocus returnKeyType="done" accessibilityLabel="Folder name"
                  onSubmitEditing={() => { if (rename.trim()) renameItem(folder, rename); setRename(null); }} />
              </View>
              <Btn label="Save" onPress={() => { if (rename.trim()) renameItem(folder, rename); setRename(null); }} />
            </Row>
          ) : null}
          <Row wrap style={{ gap: 8 }}>
            <Btn small kind="ghost" icon="pencil-outline" label="Rename" onPress={() => setRename(folder.name)} />
            <ConfirmBtn label="Delete folder" confirmLabel={folders.length || files.length ? 'Tap again: what\'s inside moves up' : 'Tap again to delete'}
              a11y={`Delete the folder ${folder.name}`}
              onConfirm={() => { const up = folder.parent ?? null; deleteFolder(folder); router.replace(up ? { pathname: '/files', params: { folder: up } } : '/files'); }} />
          </Row>
          <Muted>Deleting a folder never deletes files: what's inside moves up to {path.length > 1 ? path[path.length - 2].name : 'the top of Files'}.</Muted>
        </Section>
      ) : (
        <Section label="Storage" gap={8}>
          <DriveStorage />
          {u ? (
            <>
              {driveOn ? <Muted>Older files, photos and voice notes stay in Buddy's own storage:</Muted> : null}
              <Progress value={u.share} />
              <T v="small" c={u.near ? 'ember' : 'mute'}>{u.line}</T>
              {u.near && !driveOn ? <Muted>{u.full ? 'Your free storage is full. Delete files you no longer need.' : 'Your free storage is getting full.'}</Muted> : null}
            </>
          ) : use === 'error' ? (
            <Row style={{ gap: 8, alignItems: 'center' }}>
              <View style={{ flex: 1 }}><Muted>Couldn't read how much storage is used. Check the connection.</Muted></View>
              <Btn small kind="quiet" label="Try again" onPress={() => setAgain((x) => x + 1)} />
            </Row>
          ) : use === 'signed-out' ? <Muted>Sign in to see how much storage is used.</Muted> : <Muted>Checking how much storage is used…</Muted>}
          <Muted>{driveOn
            ? `New files go to your own Google Drive, up to 500 MB each. Buddy can only see the files it put there, not the rest of your Drive.`
            : 'Only your account can open these files: they\'re kept in your own private storage, with no public link. Each file can be up to 50 MB; your free storage is 1 GB in all, shared with photos and voice notes.'}</Muted>
        </Section>
      )}
    </Screen>
  );
}
