import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { SplitEditor, SplitView } from '@/components/money/Split';
import { closeSheet, Sheet } from '@/components/Sheet';
import { takeSplitDraft } from '@/lib/splitDraft';
import { useStore } from '@/lib/store';

/**
 * Split a bill (v1.48.0). `id` opens that spend: its split if it has one, else the editor to split it. Without one it starts
 * blank, or from the receipt just read.
 */
export default function SplitSheet() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const [draft] = useState(takeSplitDraft);
  const [saved, setSaved] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const spend = useStore((s) => { const x = s.spends?.[saved ?? id ?? '']; return x && !x.deleted ? x : undefined; });
  const view = !!spend?.split && !editing;
  return (
    <Sheet title={view ? 'Split bill' : 'Split a bill'} onClose={() => closeSheet()}>
      {view ? <SplitView spend={spend!} onEdit={() => setEditing(true)} />
        : <SplitEditor spend={spend} draft={draft} onSaved={(x) => { setSaved(x); setEditing(false); router.setParams({ id: x }); }} />}
    </Sheet>
  );
}
