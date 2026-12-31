import { useState } from 'react';
import {
  SEA_COLOURS,
  SEA_TYPES,
  seaPair,
  seaPairs,
  type SeaCard,
  type SeaView,
} from '../../../../shared/seaSaltPaper';
import Card from './Card';
import { seaTranslate, type SeaLanguage } from './i18n';
import { name, type Act } from './types';

export default function Hand({
  s,
  language,
  busy,
  assistance,
  act,
  inspect,
  declare,
}: {
  s: SeaView;
  language: SeaLanguage;
  busy: boolean;
  assistance: boolean;
  act: Act;
  inspect(card: SeaCard): void;
  declare(type: 'stop' | 'last-chance'): void;
}) {
  const [selected, setSelected] = useState<string[]>([]),
    [sort, setSort] = useState<'acquired' | 'type' | 'colour'>(
      () =>
        (localStorage.getItem('sea-hand-sort') as
          | 'acquired'
          | 'type'
          | 'colour') || 'acquired',
    );
  const t = (text: string) => seaTranslate(language, text),
    own = s.players.find((p) => p.playerId === s.yourPlayerId);
  if (!own?.hand) return null;
  const cards = [...own.hand];
  if (sort === 'type')
    cards.sort(
      (a, b) =>
        a.type.localeCompare(b.type) || a.colour.localeCompare(b.colour),
    );
  if (sort === 'colour')
    cards.sort(
      (a, b) =>
        a.colour.localeCompare(b.colour) || a.type.localeCompare(b.type),
    );
  const chosen = selected
    .map((id) => own.hand!.find((c) => c.id === id))
    .filter((c): c is SeaCard => !!c);
  const playing =
    s.phase === 'PLAY' &&
    s.turn === own.playerId &&
    s.step === 'duos' &&
    !s.paused;
  const pairs = seaPairs(own.hand),
    score = own.score!;
  return (
    <section className="sea-hand-dock" aria-label={t('Your hand')}>
      <div className="sea-hand-heading">
        <div>
          <span className="sea-eyebrow">
            {t('Your hand')} · {own.handCount}
          </span>
          <strong>
            {t('Card points')} <b key={score.total}>{score.total}</b>
            <small>
              {t('Potential colour bonus')}: {score.colourBonus}
            </small>
          </strong>
        </div>
        <label className="sea-sort">
          {t('Sort hand')}
          <select
            value={sort}
            onChange={(e) => {
              const value = e.target.value as typeof sort;
              setSort(value);
              localStorage.setItem('sea-hand-sort', value);
            }}
          >
            <option value="acquired">{t('Acquisition order')}</option>
            <option value="type">{t('Card type')}</option>
            <option value="colour">{t('Colour')}</option>
          </select>
        </label>
      </div>
      <div className="sea-hand-rail">
        {cards.map((c) => (
          <div
            className={`sea-hand-card ${selected.includes(c.id) ? 'sea-selected' : ''}`}
            key={c.id}
          >
            <button
              className="sea-card-button"
              aria-pressed={selected.includes(c.id)}
              aria-label={`${SEA_TYPES[c.type][language]} · ${SEA_COLOURS[c.colour][language]}`}
              onClick={() => {
                if (!playing) inspect(c);
                else
                  setSelected((prev) =>
                    prev.includes(c.id)
                      ? prev.filter((id) => id !== c.id)
                      : [...prev.slice(-1), c.id],
                  );
              }}
            >
              <Card card={c} language={language} />
            </button>
            <button
              className="sea-card-info"
              aria-label={`${t('Inspect card')}: ${SEA_TYPES[c.type][language]}`}
              onClick={() => inspect(c)}
            >
              ⓘ {SEA_COLOURS[c.colour].code}
            </button>
          </div>
        ))}
        {!cards.length && (
          <p className="sea-empty-hand">
            {t('Your hand is empty. Take a card to begin.')}
          </p>
        )}
      </div>
      <div className="sea-hand-tools">
        <details className="sea-breakdown">
          <summary>
            {t('Score breakdown')} · {score.total}
          </summary>
          <dl>
            {(['duos', 'collectors', 'multipliers', 'mermaids'] as const).map(
              (key) => (
                <div key={key}>
                  <dt>{t(key[0].toUpperCase() + key.slice(1))}</dt>
                  <dd>{score[key]}</dd>
                </div>
              ),
            )}
          </dl>
          <div className="sea-score-items">
            {score.items.map((i) => (
              <span key={i.type}>
                {SEA_TYPES[i.type][language]} +{i.points}
              </span>
            ))}
          </div>
        </details>
        {assistance && playing && pairs.length > 0 && (
          <details className="sea-pair-menu">
            <summary>
              {t('Available duos')} · {pairs.length}
            </summary>
            <p>{t('Choose exact cards')}</p>
            <div>
              {pairs.map(([a, b]) => (
                <button
                  key={`${a.id}-${b.id}`}
                  onClick={() => setSelected([a.id, b.id])}
                >
                  {SEA_TYPES[a.type][language]} {SEA_COLOURS[a.colour].code} +{' '}
                  {SEA_TYPES[b.type][language]} {SEA_COLOURS[b.colour].code}
                </button>
              ))}
            </div>
          </details>
        )}
      </div>
      {s.phase === 'PLAY' && (
        <div className="sea-turn-controls">
          {playing ? (
            <>
              <div className="sea-buttons">
                <button
                  disabled={
                    busy ||
                    chosen.length !== 2 ||
                    !seaPair(chosen[0], chosen[1])
                  }
                  onClick={async () => {
                    if (await act('duo', { cardIds: chosen.map((c) => c.id) }))
                      setSelected([]);
                  }}
                >
                  {t('Play selected duo')}
                </button>
                <button
                  className="sea-primary"
                  disabled={busy}
                  onClick={() => void act('end-turn')}
                >
                  {t('End turn')} →
                </button>
              </div>
              {score.total >= 7 && !s.lastChance && (
                <div className="sea-declarations">
                  <button
                    className="sea-stop"
                    disabled={busy}
                    onClick={() => declare('stop')}
                  >
                    {t('STOP')} <small>{t('Card points')}</small>
                  </button>
                  <button
                    className="sea-last"
                    disabled={busy}
                    onClick={() => declare('last-chance')}
                  >
                    {t('LAST CHANCE')}{' '}
                    <small>
                      {score.total} + {score.colourBonus} ?
                    </small>
                  </button>
                </div>
              )}
              {assistance && (
                <p className="sea-small">
                  {chosen.length < 2
                    ? t('Select two cards to play a duo.')
                    : chosen.length === 2 &&
                        seaPair(chosen[0], chosen[1]) === 'boat'
                      ? t('Extra turn!')
                      : '≈'}{' '}
                  {score.total < 7 &&
                    t(
                      '7 card points unlock STOP and LAST CHANCE. The colour bonus does not count toward 7.',
                    )}
                </p>
              )}
            </>
          ) : (
            <p className="sea-waiting">
              {s.paused
                ? t('Game paused')
                : s.turn === s.yourPlayerId
                  ? t('Your turn')
                  : `${name(s, s.turn)} · ${t('Taking a turn')}`}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
