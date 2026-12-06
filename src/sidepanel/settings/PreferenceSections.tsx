import type { Density, Settings, ThemePref } from '../../settings/store';
import { Section, Toggle } from '../components/ui';

interface Props { settings: Settings; update: (p: Partial<Settings>) => void }

const THEMES: { id: ThemePref; label: string; hint: string }[] = [
  { id: 'system', label: 'System default', hint: 'Follows your device' },
  { id: 'light', label: 'Light', hint: 'Bright glass' },
  { id: 'dark', label: 'Dark', hint: 'Dim glass' },
  { id: 'mono', label: 'Monochrome', hint: 'Pure black and white' },
];

export function AppearanceTab({ settings, update }: Props) {
  return (
    <div className="stack">
      <Section title="Theme" hint="Applies instantly everywhere, including the ChatGPT pill colours it can reach, and is remembered.">
        <div className="themes" role="radiogroup" aria-label="Theme">
          {THEMES.map((t) => (
            <button key={t.id} role="radio" aria-checked={settings.theme === t.id} className="theme" onClick={() => update({ theme: t.id })}>
              <span className="swatch" data-t={t.id} aria-hidden="true"><i /><i /><i /></span>
              <strong>{t.label}</strong>
              <small>{t.hint}</small>
            </button>
          ))}
        </div>
      </Section>
      <Section title="Interface">
        <div className="seg seg--stack" role="radiogroup" aria-label="Density">
          {(['comfortable', 'compact'] as Density[]).map((d) => (
            <button key={d} role="radio" aria-checked={settings.density === d} onClick={() => update({ density: d })}>
              <strong>{d === 'comfortable' ? 'Comfortable' : 'Compact'}</strong>
              <small>{d === 'comfortable' ? 'More breathing room.' : 'Tighter spacing, more on screen.'}</small>
            </button>
          ))}
        </div>
        <Toggle checked={settings.reduceMotion} onChange={(v) => update({ reduceMotion: v })} label="Reduce motion" hint="Turns off transitions and animations (also follows your system setting)." />
      </Section>
    </div>
  );
}

export function GeneralTab({ settings, update }: Props) {
  return (
    <div className="stack">
      <Section title="Side panel">
        <Toggle
          checked={settings.panelEverywhere}
          onChange={(v) => update({ panelEverywhere: v })}
          label="Enable Side Panel on Other Websites"
          hint="Allow BranchOff to remain accessible when browsing websites other than ChatGPT."
        />
        <p className="note">
          {settings.panelEverywhere
            ? 'On: the panel is available on every website.'
            : 'Off: the panel is only available on ChatGPT tabs. It closes when you switch to another website or tab, and the toolbar button does nothing there.'}
        </p>
      </Section>

      <Section title="Defaults">
        <Toggle checked={settings.defaultChat} onChange={(v) => update({ defaultChat: v })} label="Continue new branches in ChatGPT" hint="Pre-ticks this when you create a branch. You can still change it each time." />
      </Section>
    </div>
  );
}
