import { useState } from 'react';
import { View } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { driveSpaceText } from '@/lib/drive';
import { connectDrive, disconnectDrive, useDrive } from '@/lib/driveStore';
import { useSyncStatus } from '@/lib/sync';
import { Btn, ConfirmBtn, Muted, Progress, Row, T } from './ui';

/**
 * The Google Drive part of Files' Storage section (v1.47.0): connect, how full the Google account is, reconnect and
 * disconnect. Shows nothing until the server has Google's details, or when signed out.
 */
export function DriveStorage() {
  const d = useDrive(useShallow((s) => ({ configured: s.configured, connected: s.connected, email: s.email, needsReconnect: s.needsReconnect, used: s.used, limit: s.limit })));
  const signedOut = useSyncStatus((s) => s.status === 'signed-out' || s.status === 'off');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  if (signedOut || (!d.configured && !d.connected)) return null;

  const run = async (what: () => Promise<string | null>) => {
    setBusy(true);
    setMsg(null);
    setMsg(await what());
    setBusy(false);
  };

  if (!d.connected) {
    return (
      <View style={{ gap: 8, alignItems: 'flex-start' }}>
        <T v="small" c="ink2">Want more room? Keep new files in your own Google Drive (15 GB free with a Google account).</T>
        <Btn icon="logo-google" label="Connect Google Drive" onPress={() => void run(connectDrive)} disabled={busy} />
        {msg ? <Muted>{msg}</Muted> : null}
      </View>
    );
  }

  const space = d.used != null ? driveSpaceText(d.used, d.limit) : null;
  return (
    <View style={{ gap: 8 }}>
      <T v="bodyMedium">{d.needsReconnect ? 'Google Drive needs reconnecting' : 'Google Drive is connected'}</T>
      {d.email ? <Muted>{d.email}</Muted> : null}
      {space && !d.needsReconnect ? (
        <>
          <Progress value={space.share} />
          <T v="small" c={space.near ? 'ember' : 'mute'}>{space.line}</T>
        </>
      ) : null}
      <Row wrap style={{ gap: 8 }}>
        {d.needsReconnect ? <Btn small icon="logo-google" label="Reconnect" onPress={() => void run(connectDrive)} disabled={busy} /> : null}
        <ConfirmBtn label="Disconnect" confirmLabel="Tap again: files stay in your Drive" a11y="Disconnect Google Drive" onConfirm={() => void run(disconnectDrive)} />
      </Row>
      {msg ? <Muted>{msg}</Muted> : null}
    </View>
  );
}
