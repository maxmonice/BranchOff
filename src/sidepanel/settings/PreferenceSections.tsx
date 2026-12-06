import type { Density, Settings, ThemePref } from '../../settings/store';
import { Section, Segmented, Toggle } from '../components/ui';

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
      <Section title="Theme" hint="Applies instantly and is remembered on this device.">
        <Segmented
          variant="cards"
          label="Theme"
          value={settings.theme}
          onChange={(theme) => update({ theme })}
          options={THEMES.map((t) => ({ id: t.id, label: t.label, hint: t.hint, preview: <span className="swatch" data-t={t.id} aria-hidden="true"><i /><i /><i /></span> }))}
        />
      </Section>
      <Section title="Interface">
        <Segmented
          label="Density"
          value={settings.density}
          onChange={(density) => update({ density })}
          options={[{ id: 'comfortable', label: 'Comfortable' }, { id: 'compact', label: 'Compact' }] as { id: Density; label: string }[]}
        />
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
