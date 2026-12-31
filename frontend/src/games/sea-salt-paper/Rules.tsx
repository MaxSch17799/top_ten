import {
  SEA_COLOURS,
  SEA_DECK,
  SEA_TYPES,
  type SeaType,
} from '../../../../shared/seaSaltPaper';
import Card from './Card';
import { SEA_DESCRIPTIONS, seaTranslate, type SeaLanguage } from './i18n';
export default function Rules({ language }: { language: SeaLanguage }) {
  const t = (text: string) => seaTranslate(language, text);
  return (
    <details className="sea-rules">
      <summary>{t('How to play & card reference')}</summary>
      <div className="sea-guide">
        {[
          [
            'Draw & collect',
            'Take the top discard, or draw two privately, keep one, and discard the other. Fill an empty discard pile first.',
          ],
          [
            'Play duos deliberately',
            'Pairs score in your hand too. Playing a duo protects its cards and triggers its effect. Choose the exact two cards.',
          ],
          [
            'Stop or take a chance',
            'At 7+ card points you may STOP: everyone scores cards. LAST CHANCE gives opponents a final turn. If nobody beats you, earn cards + colour bonus; opponents earn colour only. Otherwise you earn colour only and all opponents earn cards.',
          ],
          [
            'Win the ocean',
            '2 / 3 / 4 players play to 40 / 35 / 30 points. Highest total wins, then highest points earned in the final round. Remaining ties share victory. Four mermaids win immediately after acquisition is resolved.',
          ],
          [
            'Timing & table conventions',
            'Boats immediately begin a new turn, including during LAST CHANCE. Finish other duos or declare before playing boats. At turn end, an empty deck cancels all round points, including during final turns. You may STOP before that check. LAST CHANCE cannot bypass exhaustion. With one deck card, keep it. Effects with no target simply finish.',
          ],
        ].map(([title, body], i) => (
          <article key={title}>
            <span className="sea-guide-number">0{i + 1}</span>
            <div>
              <h3>{t(title)}</h3>
              <p>{t(body)}</p>
            </div>
          </article>
        ))}
        <div className="sea-reference">
          {(Object.keys(SEA_TYPES) as SeaType[]).map((type) => (
            <article key={type}>
              <Card
                card={SEA_DECK.find((c) => c.type === type)}
                language={language}
              />
              <div>
                <h3>
                  {SEA_TYPES[type][language]}{' '}
                  <small>×{SEA_TYPES[type].count}</small>
                </h3>
                <p>{SEA_DESCRIPTIONS[type][language === 'de' ? 1 : 0]}</p>
              </div>
            </article>
          ))}
        </div>
        <h3>{t('Deck colours')}</h3>
        <div className="sea-swatches">
          {Object.values(SEA_COLOURS).map((c) => (
            <span key={c.code}>
              <i style={{ background: c.hex }} />
              {c.code} · {c[language]} <strong>{c.count}</strong>
            </span>
          ))}
        </div>
        <p className="sea-small">
          {t(
            'Colour totals verified against the official game aids. Type-to-colour mapping is provisional and fixed.',
          )}
        </p>
      </div>
    </details>
  );
}
