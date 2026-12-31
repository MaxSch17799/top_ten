import { useState } from 'react';
import type { SeaSettings, SeaView } from '../../../../shared/seaSaltPaper';
import { seaTranslate, type SeaLanguage } from './i18n';
export default function Settings({
  s,
  language,
  busy,
  apply,
}: {
  s: SeaView;
  language: SeaLanguage;
  busy: boolean;
  apply(settings: SeaSettings): Promise<boolean>;
}) {
  const [settings, setSettings] = useState(s.settings),
    t = (text: string) => seaTranslate(language, text);
  return (
    <form
      className="sea-settings"
      onSubmit={(e) => {
        e.preventDefault();
        void apply(settings);
      }}
    >
      <p className="sea-eyebrow">{t('Settings')}</p>
      <h2>{t('Your table is taking shape.')}</h2>
      <p className="sea-small">
        {t(
          'Official rules are the default. Custom targets and fixed rounds are house rules.',
        )}
      </p>
      {(
        [
          ['target', 'Target score (0 = official)', 1000],
          ['fixedRounds', 'Fixed rounds (0 = unlimited)', 100],
          ['turnSeconds', 'Turn timer in seconds (0 = off)', 600],
        ] as const
      ).map(([key, label, max]) => (
        <label key={key}>
          {t(label)}
          <input
            type="number"
            min="0"
            max={max}
            required
            value={settings[key]}
            onChange={(e) =>
              setSettings({ ...settings, [key]: Number(e.target.value) })
            }
          />
        </label>
      ))}
      <label>
        {t('Starting player')}
        <select
          value={settings.startingPlayer ?? ''}
          onChange={(e) =>
            setSettings({ ...settings, startingPlayer: e.target.value || null })
          }
        >
          <option value="">{t('Random')}</option>
          {s.players.map((p) => (
            <option key={p.playerId} value={p.playerId}>
              {p.nickname}
            </option>
          ))}
        </select>
      </label>
      <label className="sea-check">
        <input
          type="checkbox"
          checked={settings.autoNext}
          onChange={(e) =>
            setSettings({ ...settings, autoNext: e.target.checked })
          }
        />
        {t('Automatically start next round')}
      </label>
      <button disabled={busy} className="sea-primary">
        {t('Apply settings')}
      </button>
    </form>
  );
}
