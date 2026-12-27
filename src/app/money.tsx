import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { Budgets } from '@/components/money/Budgets';
import { FlowPill, History, type HistoryView } from '@/components/money/History';
import { Actions, HomeTop, SideTab, Summary, type HomeSide } from '@/components/money/Home';
import { AffordTab } from '@/components/money/Afford';
import { BottomNav, goBack, M, Page, Pill, TopBar, type MoneyTab, type PageHandle } from '@/components/money/kit';
import { BillsTab, CurrencyPicker, MoneySettingsToggle, WaitTab, WorthTab } from '@/components/money/parts';
import { Pockets } from '@/components/money/Pockets';
import { SplitsTab } from '@/components/money/Split';
import { WeatherTab } from '@/components/money/Weather';
import { HideAmounts, useMoney } from '@/components/Money';
import { Btn } from '@/components/ui';
import { runAutoBills, smooth } from '@/lib/moneyActions';
import { today } from '@/lib/store';

type Sub = 'weather' | 'afford' | 'bills' | 'worth' | 'wait' | 'split';
const SUBS: Record<Sub, string> = { weather: 'Money weather', afford: 'Can I afford it?', bills: 'Bills', worth: 'Net worth', wait: 'Wait list', split: 'Split bills' };
/** Older links used other names for the tabs. */
const TABS: Record<string, MoneyTab> = { home: 'home', spend: 'home', pockets: 'pockets', pots: 'pockets', budgets: 'budgets', history: 'history', settings: 'settings' };

/**
 * Money (v1.17.0; redrawn in v1.41.0 after the screens the user showed): home with net worth, pockets (savings pots),
 * budgets, histories and settings behind its own bottom bar. Bills, the wait list and the monthly check-in sit under
 * Actions. All typed in by the user; every change syncs.
 */
export default function Money() {
  const params = useLocalSearchParams<{ tab?: string; view?: string }>();
  const sub = params.tab && params.tab in SUBS ? (params.tab as Sub) : null;
  const [tab, setTab] = useState<MoneyTab>(TABS[params.tab ?? ''] ?? 'home');
  const [side, setSide] = useState<HomeSide>('summary');
  const [view, setView] = useState<HistoryView>(params.view === 'calendar' ? 'calendar' : 'list');
  useEffect(() => { if (params.tab && TABS[params.tab]) setTab(TABS[params.tab]); }, [params.tab]);
  const m = useMoney();
  const d = today();
  const scroller = useRef<PageHandle>(null);
  useEffect(() => { runAutoBills(d); }, [d]);

  if (sub) {
    return (
      <Page top={<TopBar title={SUBS[sub]} right={<HideAmounts />} />}>
        {sub === 'weather' ? <WeatherTab d={d} /> : sub === 'afford' ? <AffordTab d={d} /> : sub === 'bills' ? <BillsTab d={d} /> : sub === 'worth' ? <WorthTab d={d} /> : sub === 'split' ? <SplitsTab d={d} /> : <WaitTab d={d} />}
      </Page>
    );
  }

  // First visit: nothing can be shown until amounts have a currency.
  if (!m.currency) {
    return (
      <Page center top={<View style={{ position: 'absolute', top: 0, left: 0, right: 0 }}><HomeTop /></View>}>
        <M s={36} w={700} header>Money</M>
        <CurrencyPicker />
      </Page>
    );
  }

  // The tab you're already on glides back to the top (v1.48.1).
  const go = (t: MoneyTab) => {
    if (t === tab) { scroller.current?.toTop(); return; }
    smooth(false); setTab(t);
  };
  const pill = tab === 'home' ? <Pill label="Add Transaction" onPress={() => router.push('/spend')} />
    : tab === 'pockets' ? <Pill label="Add Pocket" onPress={() => router.push('/money-pot')} />
      : tab === 'budgets' ? <Pill label="Add Budget" onPress={() => router.push('/money-budget')} />
        : tab === 'history' && view === 'list' ? <FlowPill d={d} /> : null;

  return (
    <Page
      center={tab === 'home' || tab === 'pockets' || tab === 'budgets'}
      top={tab === 'home' ? <View style={{ position: 'absolute', top: 0, left: 0, right: 0 }}><HomeTop /></View> : null}
      side={tab === 'home' ? <SideTab side={side} onSide={(s) => { smooth(false); setSide(s); }} /> : null}
      action={pill}
      handle={scroller}
      footer={<BottomNav tab={tab} onTab={go} />}
    >
      {tab === 'home' ? (
        side === 'summary' ? <Summary d={d} onPockets={() => go('pockets')} /> : <View style={{ paddingTop: 52 }}><Actions d={d} open={(t) => router.push({ pathname: '/money', params: { tab: t } })} /></View>
      ) : tab === 'pockets' ? <Pockets /> : tab === 'budgets' ? <Budgets d={d} /> : tab === 'history' ? <History d={d} view={view} onView={setView} /> : (
        <View style={{ gap: 20 }}>
          <M s={36} w={700} header>Settings</M>
          <MoneySettingsToggle start />
          <Btn kind="ghost" icon="business-outline" label="Accounts and monthly check-in" onPress={() => router.push({ pathname: '/money', params: { tab: 'worth' } })} />
          <Btn kind="quiet" icon="chevron-back" label="Leave Money" onPress={() => goBack('/')} />
        </View>
      )}
    </Page>
  );
}
