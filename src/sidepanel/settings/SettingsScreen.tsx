import { useState } from 'react';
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

  return (
    <>
      <ScreenHeader title="Settings" sub={auth.account ? auth.account.email : 'This device only'} onBack={onBack} onMenu={onMenu} />
      <Tabs tabs={TABS} value={tab} onChange={onTab} label="Settings sections" />
      <div className="scroll" role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} key={tab}>
        <div className="column column--narrow page">
          {tab === 'profile' && <AccountGate auth={auth} onDone={done}>{(a) => <ProfileTab account={a} />}</AccountGate>}
          {tab === 'account' && <AccountGate auth={auth} onDone={done}>{(a) => <AccountTab account={a} onSignedOut={onBack} />}</AccountGate>}
          {tab === 'appearance' && <AppearanceTab settings={settings} update={update} />}
          {tab === 'general' && <GeneralTab settings={settings} update={update} />}
          {tab === 'privacy' && <PrivacyTab account={auth.status === 'signedIn' ? auth.account : null} state={state} />}
        </div>
      </div>
    </>
  );
}
