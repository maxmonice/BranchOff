import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { AuthState } from '../../auth/useAuth';
import type { StoredState } from '../../storage/schema';
import { type TabDef, ScreenHeader, Tabs } from '../components/ui';
import { useSettings } from '../hooks/useSettings';
import { AccountGate, AccountTab, PrivacyTab, ProfileTab } from './AccountSections';
import { AppearanceTab, GeneralTab } from './PreferenceSections';

export type SettingsTab = 'profile' | 'account' | 'appearance' | 'general' | 'privacy';

const TABS: TabDef<SettingsTab>[] = [
  { id: 'profile', label: 'Profile', icon: 'user' },
  { id: 'account', label: 'Account', icon: 'card' },
  { id: 'appearance', label: 'Appearance', icon: 'palette' },
  { id: 'general', label: 'General', icon: 'sliders' },
  { id: 'privacy', label: 'Privacy', icon: 'shield' },
];

interface Props {
  tab: SettingsTab;
  onTab: (t: SettingsTab) => void;
  auth: AuthState;
  state: StoredState;
  onBack: () => void;
  onMenu: () => void;
}

/** One place for everything configurable: account-bound tabs on the left of the bar, preferences after them. */
export function SettingsScreen({ tab, onTab, auth, state, onBack, onMenu }: Props) {
  const { settings, update } = useSettings();
  const [, force] = useState(0); // re-render after sign-out so the gate shows the sign-in form
  const done = () => force((n) => n + 1);

  // The header and tabs float over the scroller as frosted glass; keep the scroller's padding in step with their height.
  const stage = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const st = stage.current, t = top.current;
    if (!st || !t) return;
    const sync = () => st.style.setProperty('--top-h', `${t.offsetHeight}px`);
    const ro = new ResizeObserver(sync);
    ro.observe(t);
    sync();
    return () => ro.disconnect();
  }, []);

  return (
    <div className="stage" ref={stage} style={{ '--dock-h': '0px' } as CSSProperties}>
      <div className="stage__top stage__top--stack" ref={top}>
        <ScreenHeader title="Settings" sub={auth.account ? auth.account.email : 'This device only'} onBack={onBack} onMenu={onMenu} />
        <Tabs tabs={TABS} value={tab} onChange={onTab} label="Settings sections" />
      </div>
      <div className="scroll liquid liquid--end" role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} key={tab}>
        <div className="column column--narrow page">
          {tab === 'profile' && <AccountGate auth={auth} onDone={done}>{(a) => <ProfileTab account={a} />}</AccountGate>}
          {tab === 'account' && <AccountGate auth={auth} onDone={done}>{(a) => <AccountTab account={a} onSignedOut={onBack} />}</AccountGate>}
          {tab === 'appearance' && <AppearanceTab settings={settings} update={update} />}
          {tab === 'general' && <GeneralTab settings={settings} update={update} />}
          {tab === 'privacy' && <PrivacyTab account={auth.status === 'signedIn' ? auth.account : null} state={state} />}
        </div>
      </div>
    </div>
  );
}
