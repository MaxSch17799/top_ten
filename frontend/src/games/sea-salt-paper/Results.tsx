import type { SeaView } from '../../../../shared/seaSaltPaper';
import { seaTranslate, type SeaLanguage } from './i18n';
export default function Results({
  s,
  language,
}: {
  s: SeaView;
  language: SeaLanguage;
}) {
  const t = (text: string) => seaTranslate(language, text),
    r = s.result;
  return (
    <section className="sea-results" aria-label={t('Round results')}>
      <p className="sea-eyebrow">
        {s.winners.length
          ? t(s.winners.length > 1 ? 'Shared victory' : 'Victory')
          : `${t('Round')} ${s.round}`}
      </p>
      <h1>
        {s.winners.length
          ? s.winners
              .map((id) => s.players.find((p) => p.playerId === id)?.nickname)
              .join(' & ')
          : t(
              r?.reason === 'last-chance'
                ? r.betWon
                  ? 'Bet won'
                  : 'Bet lost'
                : r?.reason === 'exhausted'
                  ? 'Deck exhausted · no points'
                  : 'Round results',
            )}
      </h1>
      {s.victory === 'mermaids' && (
        <p className="sea-mermaid-win">
          ✧ ✧ ✧ ✧<br />
          {t('Four mermaids · instant victory')}
        </p>
      )}
      {r?.reason === 'last-chance' && (
        <p>
          {s.players.find((p) => p.playerId === r.caller)?.nickname} ·{' '}
          {t(r.betWon ? 'Bet won' : 'Bet lost')}
        </p>
      )}
      {r && (
        <div className="sea-table-scroll">
          <table>
            <thead>
              <tr>
                <th>{t('Players')}</th>
                <th>{t('Card score')}</th>
                <th>{t('Colour bonus')}</th>
                <th>{t('Earned')}</th>
                <th>{t('Total')}</th>
              </tr>
            </thead>
            <tbody>
              {[...s.players]
                .sort(
                  (a, b) =>
                    b.total - a.total ||
                    (r.earned[b.playerId] ?? 0) - (r.earned[a.playerId] ?? 0),
                )
                .map((p) => (
                  <tr
                    key={p.playerId}
                    className={
                      s.winners.includes(p.playerId) ? 'sea-winner' : ''
                    }
                  >
                    <th>
                      {s.winners.includes(p.playerId) ? '✦ ' : ''}
                      {p.nickname}
                      {r.caller === p.playerId && r.reason === 'last-chance'
                        ? ' ⚑'
                        : ''}
                    </th>
                    <td>{r.scores[p.playerId].total}</td>
                    <td>{r.scores[p.playerId].colourBonus}</td>
                    <td>
                      <strong>+{r.earned[p.playerId]}</strong>
                    </td>
                    <td>{p.total}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      )}
      <details>
        <summary>{t('Round history')}</summary>
        <div className="sea-table-scroll">
          <table>
            <thead>
              <tr>
                <th>{t('Round')}</th>
                {s.players.map((p) => (
                  <th key={p.playerId}>{p.nickname}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {s.history.map((h) => (
                <tr key={h.round}>
                  <th>
                    {h.round} ·{' '}
                    {t(
                      h.reason === 'stop'
                        ? 'STOP'
                        : h.reason === 'last-chance'
                          ? 'LAST CHANCE'
                          : h.reason === 'exhausted'
                            ? 'Deck exhausted · no points'
                            : 'Mermaids',
                    )}
                  </th>
                  {s.players.map((p) => (
                    <td key={p.playerId}>+{h.earned[p.playerId]}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}
