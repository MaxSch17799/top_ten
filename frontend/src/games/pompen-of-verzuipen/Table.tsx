import type { CSSProperties } from 'react';
import type { PompenSeat, PompenView } from '../../../../shared/pompenOfVerzuipen';
import { Lifebuoy, Tank, WaterCard, WeatherCard } from './Art';
import { nameOf, seated, signed, verdicts, weatherLabel } from './helpers';

function status(p: PompenSeat, s: PompenView) {
  if (p.drowned) return 'Drowned';
  if (s.phase === 'PLAY' && p.chosen) return 'Ready ✓';
  if (p.auto) return 'Autopilot';
  if (!p.connected) return 'Offline';
  if (s.phase === 'PLAY') return 'Thinking…';
  return p.level ? `Water ${p.level}` : 'Dry';
}

/** The whole public table: one boat per player. */
export function Crew({ s }: { s: PompenView }) {
  const players = seated(s);
  return <ul className="pv-crew" data-count={players.length} aria-label="Everyone's boats">
    {players.map(p => <li key={p.playerId} data-pv-player={p.playerId}
      className={`${p.playerId === s.yourPlayerId ? 'is-you' : ''} ${p.drowned ? 'is-drowned' : ''} ${p.chosen ? 'is-ready' : ''}`}
      aria-label={`${p.nickname}: ${p.drowned ? 'drowned' : `${p.level ? `water ${p.level}` : 'dry'}, ${p.buoys} lifebuoys`}, ${p.total} points. ${status(p, s)}`}>
      <Tank level={p.level} max={s.maxWater} drowned={p.drowned} />
      <strong className="pv-name">{p.nickname}{p.playerId === s.yourPlayerId && <small> (you)</small>}</strong>
      <span className="pv-crew-row">
        <span className="pv-crew-buoys" key={p.buoys}><Lifebuoy size={15} spent={!p.buoys} />{p.buoys}</span>
        <span className="pv-crew-total">{signed(p.total)} pt</span>
      </span>
      <small className="pv-status" data-idle={status(p, s) === 'Thinking…' || undefined}>{status(p, s)}</small>
    </li>)}
  </ul>;
}

export function Tides({ s }: { s: PompenView }) {
  if (!s.tides) return null;
  return <section className="pv-tides" aria-label="Water cards this turn">
    <div key={`${s.round}-${s.turn}-low`}><WaterCard level={s.tides[0]} max={s.maxWater} label={`Lower water card ${s.tides[0]}`} /><small>for the <b>highest</b> card</small></div>
    <div key={`${s.round}-${s.turn}-high`}><WaterCard level={s.tides[1]} max={s.maxWater} label={`Higher water card ${s.tides[1]}`} /><small>for the <b>second</b> highest</small></div>
  </section>;
}

/** The flip: every card at once, highest first, with what it cost. */
export function Reveal({ s }: { s: PompenView }) {
  const t = s.lastTurn;
  if (!t) return null;
  return <section className="pv-reveal" aria-label="Cards flipped" key={`${t.round}-${t.turn}`}>
    <ul className="pv-verdict" role="status">{verdicts(s, t).map(line => <li key={line}>{line}</li>)}</ul>
    <ol>{t.plays.map((play, i) => {
      const take = t.takes.find(x => x.playerId === play.playerId);
      const drowned = t.drowned.includes(play.playerId), lost = t.lost.includes(play.playerId);
      return <li key={play.playerId} style={{ '--delay': `${i * 110}ms` } as CSSProperties} className={drowned ? 'is-drowned' : lost ? 'is-hit' : ''}>
        <span role="img" aria-label={weatherLabel(play.card)}><WeatherCard card={play.card} /></span>
        <span className="pv-reveal-who"><strong>{nameOf(s, play.playerId)}</strong>{play.auto && <small>random card</small>}
          <span className="pv-outcome">{drowned ? 'Drowned!' : lost ? <><Lifebuoy size={14} /> −1 lifebuoy</> : take ? 'Takes on water' : 'Stays put'}</span></span>
        {take ? <WaterCard level={take.water} max={s.maxWater} label={`Takes water ${take.water}`} /> : <span className="pv-reveal-none" aria-hidden="true">–</span>}
      </li>;
    })}</ol>
  </section>;
}

export function Results({ s }: { s: PompenView }) {
  const last = s.results.at(-1);
  const final = s.phase === 'COMPLETED';
  const order = [...seated(s)].sort((a, b) => b.total - a.total);
  const winners = s.winners.map(id => nameOf(s, id));
  return <section className={`pv-results ${winners.length ? 'is-final' : ''}`} aria-label={final ? 'Final scoreboard' : 'Round results'}>
    <p className="pv-eyebrow">{final ? (s.endedReason ?? 'The storm has passed') : `Round ${s.round} of ${s.totalRounds}`}</p>
    <h2>{winners.length ? `${winners.join(' & ')} ${winners.length > 1 ? 'share the win!' : 'wins!'}` : final ? 'Game over' : 'Round complete'}</h2>
    {s.results.length > 0 && <ol className="pv-scores">{order.map((p, i) => {
      const row = last?.rows.find(r => r.playerId === p.playerId);
      return <li key={p.playerId} className={s.winners.includes(p.playerId) ? 'is-winner' : ''}>
        <span className="pv-rank">{i && order[i - 1].total === p.total ? '=' : i + 1}</span>
        <span className="pv-score-name"><strong>{p.nickname}</strong>
          {row && <small>{row.drowned ? 'drowned −1' : <>{row.buoys} lifebuoy{row.buoys === 1 ? '' : 's'}{row.lowestWater ? ' · driest boat +1' : ''}</>}</small>}</span>
        {row && <span className="pv-score-round">{row.score >= 0 ? '+' : ''}{signed(row.score)}</span>}
        <b>{signed(p.total)}</b>
      </li>;
    })}</ol>}
  </section>;
}
