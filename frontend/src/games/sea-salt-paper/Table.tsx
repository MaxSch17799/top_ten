import { useEffect, useState } from 'react';
import {
  SEA_TYPES,
  type SeaCard,
  type SeaView,
} from '../../../../shared/seaSaltPaper';
import Card from './Card';
import { seaTranslate, type SeaLanguage } from './i18n';
import type { Act } from './types';

export function Timer({ s, receivedAt }: { s: SeaView; receivedAt: number }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
  }, []);
  const deadline = s.deadline ?? s.nextRoundAt;
  return deadline ? (
    <span className="sea-timer" role="timer">
      {Math.max(
        0,
        Math.ceil((deadline - s.serverNow - (now - receivedAt)) / 1000),
      )}
      s
    </span>
  ) : null;
}
export function PublicTable({
  s,
  language,
  inspect,
}: {
  s: SeaView;
  language: SeaLanguage;
  inspect(card: SeaCard): void;
}) {
  const t = (text: string) => seaTranslate(language, text);
  return (
    <section className="sea-seats" aria-label={t('Players')}>
      {s.players.map((p) => (
        <article
          key={p.playerId}
          className={`sea-seat ${s.turn === p.playerId ? 'sea-active' : ''}`}
        >
          <div className="sea-seat-header">
            <span
              className={`sea-presence ${p.connected ? 'online' : ''}`}
              title={t(p.connected ? 'Ready' : 'Offline')}
            />
            <strong>
              {p.nickname}
              {p.playerId === s.yourPlayerId && <small> · {t('You')}</small>}
            </strong>
            <span className="sea-seat-score">
              {p.total}
              <small>{t('total')}</small>
            </span>
          </div>
          <div className="sea-seat-meta">
            <span>
              {p.handCount} {t('cards')}
            </span>
            <span>
              {p.protected
                ? `♧ ${t('Protected')}`
                : s.turn === p.playerId
                  ? t('Taking a turn')
                  : !p.connected
                    ? t('Offline')
                    : '≈'}
            </span>
          </div>
          <div
            className="sea-public-rail"
            aria-label={`${p.nickname} · ${t('Public cards')}`}
          >
            {p.played.length ? (
              p.played.map((c) => (
                <button
                  className="sea-card-button"
                  key={c.id}
                  onClick={() => inspect(c)}
                  aria-label={`${t('Inspect card')}: ${SEA_TYPES[c.type][language]}`}
                >
                  <Card card={c} language={language} />
                </button>
              ))
            ) : (
              <span className="sea-small">{t('No duos played yet')}</span>
            )}
          </div>
          {p.protected && p.hand && (
            <details
              className="sea-revealed"
              open={s.phase === 'RESULTS' || s.phase === 'COMPLETED'}
            >
              <summary>
                {t('Revealed hand')} · {p.score?.total} {t('card points.')}
              </summary>
              <div className="sea-public-rail">
                {p.hand.map((c) => (
                  <button
                    key={c.id}
                    className="sea-card-button"
                    onClick={() => inspect(c)}
                  >
                    <Card card={c} language={language} />
                  </button>
                ))}
              </div>
            </details>
          )}
        </article>
      ))}
    </section>
  );
}
export function Piles({
  s,
  language,
  busy,
  act,
  inspect,
}: {
  s: SeaView;
  language: SeaLanguage;
  busy: boolean;
  act: Act;
  inspect(card: SeaCard): void;
}) {
  const t = (text: string) => seaTranslate(language, text),
    allowed =
      !busy && !s.paused && s.phase === 'PLAY' && s.turn === s.yourPlayerId;
  return (
    <section className="sea-piles" aria-label={t('Draw & collect')}>
      <div className="sea-pile">
        <button
          className="sea-card-button"
          disabled={!allowed || s.step !== 'acquire' || !s.deckCount}
          onClick={() => void act('draw')}
          aria-label={t('Draw two')}
        >
          <Card back />
        </button>
        <strong>{t('Draw two')}</strong>
        <small>
          {s.deckCount} {t('cards')}
        </small>
      </div>
      {s.discards.map((pile, i) => (
        <div className="sea-pile" key={i}>
          <button
            className={`sea-card-button ${!pile.top ? 'sea-empty-pile' : ''}`}
            disabled={
              !allowed ||
              (s.step !== 'acquire' && s.step !== 'crab-pile') ||
              !pile.top
            }
            onClick={() =>
              void act(s.step === 'crab-pile' ? 'crab-pile' : 'take', {
                pile: i,
              })
            }
            aria-label={t(i === 0 ? 'Left discard' : 'Right discard')}
          >
            {pile.top ? (
              <Card card={pile.top} language={language} />
            ) : (
              <span>
                ≈<small>{t('Empty')}</small>
              </span>
            )}
          </button>
          <strong>{t(i === 0 ? 'Left discard' : 'Right discard')}</strong>
          <small>
            {pile.count} {t('cards')}{' '}
            {pile.top && (
              <button
                className="sea-info"
                aria-label={`${t('Inspect card')}: ${SEA_TYPES[pile.top.type][language]}`}
                onClick={() => inspect(pile.top!)}
              >
                ⓘ
              </button>
            )}
          </small>
        </div>
      ))}
    </section>
  );
}
export function Decision({
  s,
  language,
  busy,
  act,
}: {
  s: SeaView;
  language: SeaLanguage;
  busy: boolean;
  act: Act;
}) {
  const t = (text: string) => seaTranslate(language, text);
  if (
    s.yourPlayerId !== s.turn ||
    s.phase !== 'PLAY' ||
    s.step === 'acquire' ||
    s.step === 'duos'
  )
    return null;
  return (
    <section
      className="sea-decision"
      aria-live="polite"
      aria-label={t('Your turn')}
    >
      {s.drawn && (
        <>
          <h2>{t('Choose one card to keep. Only you can see these cards.')}</h2>
          <div className="sea-choices">
            {s.drawn.map((c) => (
              <button
                className="sea-choice"
                disabled={busy || s.paused}
                key={c.id}
                onClick={() => void act('keep', { cardId: c.id })}
              >
                <Card card={c} language={language} />
                <span>{t('Keep this card')}</span>
              </button>
            ))}
          </div>
        </>
      )}
      {s.discardCard && (
        <>
          <h2>{t('Place the other card on a discard pile.')}</h2>
          <div className="sea-discard-choice">
            <Card card={s.discardCard} language={language} />
            <div>
              {s.discards.some((p) => !p.count) && (
                <p>{t('Use the empty pile.')}</p>
              )}
              {s.discards.map((pile, i) => (
                <button
                  key={i}
                  disabled={
                    busy ||
                    s.paused ||
                    (s.discards.some((p) => !p.count) && !!pile.count)
                  }
                  onClick={() => void act('discard', { pile: i })}
                >
                  {t(i === 0 ? 'Discard left' : 'Discard right')}
                </button>
              ))}
            </div>
          </div>
        </>
      )}
      {s.step === 'crab-pile' && (
        <h2>{t('Choose one pile before looking inside.')}</h2>
      )}
      {s.crabCards && (
        <>
          <h2>{t('Retrieve one card. The other pile remains private.')}</h2>
          <div className="sea-inspection">
            {s.crabCards.map((c) => (
              <button
                className="sea-choice"
                disabled={busy || s.paused}
                key={c.id}
                onClick={() => void act('crab-card', { cardId: c.id })}
              >
                <Card card={c} language={language} />
                <span>{t('Take this card')}</span>
              </button>
            ))}
          </div>
        </>
      )}
      {s.step === 'steal' && (
        <>
          <h2>{t('Choose a hand to steal from.')}</h2>
          <p>{t('A random private card will be transferred.')}</p>
          <div className="sea-buttons">
            {s.players
              .filter(
                (p) =>
                  p.playerId !== s.yourPlayerId &&
                  p.handCount > 0 &&
                  !p.protected,
              )
              .map((p) => (
                <button
                  key={p.playerId}
                  disabled={busy || s.paused}
                  onClick={() => void act('steal', { playerId: p.playerId })}
                >
                  {t('Steal from')} {p.nickname} <small>({p.handCount})</small>
                </button>
              ))}
          </div>
        </>
      )}
    </section>
  );
}
