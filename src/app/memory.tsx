import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { LayoutAnimation, Platform, Pressable, Switch, View } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { Btn, Chip, ConfirmBtn, Empty, Field, Muted, Row, Screen, Section, T } from '@/components/ui';
import { useBuddy } from '@/lib/buddyStore';
import { EXAMPLES, FACT_MAX, FACTS_LEAN, factSaid, sameFact, tidyFact } from '@/lib/facts';
import { tap, tick } from '@/lib/haptics';
import { selectFacts, uid, useStore } from '@/lib/store';
import type { Fact } from '@/lib/types';
import { useTheme } from '@/theme';

const smooth = () => { if (Platform.OS !== 'web') LayoutAnimation.configureNext(LayoutAnimation.create(220, 'easeInEaseOut', 'opacity')); };

/**
 * What Buddy knows about me (v1.45.0): the lasting facts Buddy gets with every chat. Everything he remembers is here, to read,
 * change, lock or delete; nothing is kept anywhere the user can't see it.
 */
export default function MemoryPage() {
  const facts = useStore(useShallow(selectFacts));
  const hasLocal = useBuddy((s) => !!s.localModel.trim());
  const [line, setLine] = useState('');
  const [lock, setLock] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [gone, setGone] = useState<Fact | null>(null);
  const { upsert, patch, remove, restore } = useStore.getState();
  const locked = facts.filter((f) => f.private).length;

  // "Remember that I'm paid on the 25th" typed here means the same as in the chat.
  const text = factSaid(line) ?? tidyFact(line);
  const add = () => {
    if (!text) return;
    const same = facts.find((f) => sameFact(f.text, text));
    smooth(); tap();
    if (same) patch('facts', same.id, { text, ...(lock ? { private: true } : {}) });
    else upsert('facts', { id: uid(), text, ...(lock ? { private: true } : {}), createdAt: Date.now(), updatedAt: Date.now() });
    setLine(''); setLock(false); setGone(null);
  };
  const del = (f: Fact) => { smooth(); remove('facts', f.id); setOpen(null); setGone(f); };

  return (
    <Screen eyebrow="Buddy’s memory" title="What Buddy knows about me" back
      sub={facts.length ? [`${facts.length} ${facts.length === 1 ? 'fact' : 'facts'}`, locked ? `${locked} private` : ''].filter(Boolean).join(' · ') : 'Lasting things Buddy should always keep in mind. He gets them with every chat.'}>
      <View style={{ gap: 10 }}>
        <Row>
          <View style={{ flex: 1 }}>
            <Field value={line} onChangeText={setLine} onSubmitEditing={add} returnKeyType="done" maxLength={FACT_MAX}
              placeholder="I’m paid on the 25th…" accessibilityLabel="Something Buddy should know" />
          </View>
          <Btn label="Add" icon="add" onPress={add} disabled={!text} />
        </Row>
        <Row style={{ justifyContent: 'space-between' }}>
          <Muted style={{ flex: 1 }}>Keep it private</Muted>
          <Switch value={lock} onValueChange={(v) => { tick(); setLock(v); }} accessibilityLabel="Keep the new fact private" />
        </Row>
      </View>

      {gone ? (
        <Row style={{ justifyContent: 'space-between' }}>
          <Muted style={{ flex: 1 }}>{`Deleted “${gone.text}”`}</Muted>
          <Btn small kind="quiet" icon="arrow-undo-outline" label="Undo" onPress={() => { smooth(); restore('facts', gone.id); setGone(null); }} />
        </Row>
      ) : null}

      <Section label="Facts" gap={0}>
        {facts.length ? facts.map((f, i) => (
          <FactRow key={f.id} f={f} last={i === facts.length - 1} open={open === f.id} onOpen={() => { smooth(); setOpen(open === f.id ? null : f.id); }}
            onSave={(v) => { patch('facts', f.id, { text: v }); smooth(); setOpen(null); }} onDelete={() => del(f)} />
        )) : <Empty text="Nothing yet. Type one above, tap an example, or tell Buddy “remember I’m paid on the 25th”." />}
      </Section>

      {facts.length < 3 ? (
        <Section label="Examples" gap={8}>
          <Row wrap style={{ gap: 8 }}>{EXAMPLES.map((x) => <Chip key={x} label={x} onPress={() => setLine(x)} />)}</Row>
        </Section>
      ) : null}

      <Section label="Who sees these" gap={8}>
        <Muted>Whichever AI answers you gets them with your message, the free services included. They sync to your own devices like the rest of Buddy.</Muted>
        <Muted>{`A private fact (the lock) only ever goes to your local model, never to Claude, the free services or a web search.${hasLocal ? '' : ' There’s no local model set up on this device, so Buddy can’t use private facts here yet.'}`}</Muted>
        <Muted>To tell Buddy one in the chat, type “remember privately: …”. The app keeps it without asking any AI. Type it, don’t say it: speech-to-text runs online.</Muted>
        <Muted>Locking a fact you’ve already chatted about? Start a new chat too, because the old messages still mention it.</Muted>
        {facts.filter((f) => !f.private).length > FACTS_LEAN ? <Muted>{`The free services get the newest ${FACTS_LEAN}, because their limits are small.`}</Muted> : null}
      </Section>
    </Screen>
  );
}

/** One fact: tap to change it, the lock on the right keeps it private. */
function FactRow({ f, last, open, onOpen, onSave, onDelete }: { f: Fact; last: boolean; open: boolean; onOpen: () => void; onSave: (v: string) => void; onDelete: () => void }) {
  const t = useTheme();
  const [text, setText] = useState(f.text);
  const clean = tidyFact(text);
  const toggle = () => { tick(); useStore.getState().patch('facts', f.id, { private: !f.private }); };
  return (
    <View style={{ borderBottomWidth: last ? 0 : 1, borderColor: t.lineSoft, paddingVertical: 4 }}>
      <Row style={{ gap: 4 }}>
        <Pressable onPress={() => { setText(f.text); onOpen(); }} accessibilityRole="button" aria-expanded={open} accessibilityLabel={`Change “${f.text}”`}
          style={({ pressed }) => ({ flex: 1, minHeight: 48, justifyContent: 'center', paddingVertical: 8, opacity: pressed ? 0.6 : 1 })}>
          <T>{f.text}</T>
          {f.private ? <T v="meta" c="mute">Private: local model only</T> : null}
        </Pressable>
        <Pressable onPress={toggle} hitSlop={4} accessibilityRole="switch" aria-checked={!!f.private} accessibilityLabel={`Keep “${f.text}” private`}
          style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name={f.private ? 'lock-closed' : 'lock-open-outline'} size={18} color={f.private ? t.ember : t.faint} />
        </Pressable>
      </Row>
      {open ? (
        <View style={{ gap: 10, paddingBottom: 12 }}>
          <Field big value={text} onChangeText={setText} multiline maxLength={FACT_MAX} accessibilityLabel="Change this fact" />
          <Row style={{ justifyContent: 'space-between' }}>
            <ConfirmBtn label="Delete" onConfirm={onDelete} />
            <Row>
              <Btn small kind="quiet" label="Cancel" onPress={onOpen} />
              <Btn small label="Save" icon="checkmark" onPress={() => onSave(clean)} disabled={!clean} />
            </Row>
          </Row>
        </View>
      ) : null}
    </View>
  );
}
