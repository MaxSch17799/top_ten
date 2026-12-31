import { useState } from 'react';
import type { PompenView } from '../../../../shared/pompenOfVerzuipen';
import { handBuoys } from '../../../../shared/pompenOfVerzuipen';
import { Lifebuoy, WeatherCard } from './Art';
import { weatherLabel } from './helpers';

/**
 * Your cards. Picking and playing are two taps so a stray thumb never commits a card.
 * Mounted fresh every turn, so a half-made pick cannot leak into the next one.
 */
export default function Hand({ s, busy, play }: { s: PompenView; busy: boolean; play: (card: number) => Promise<boolean> }) {
  const [picked, setPicked] = useState<number | null>(null);
  const me = s.players.find(p => p.playerId === s.yourPlayerId)!;
  const open = s.phase === 'PLAY' && !s.paused && !me.drowned;
  const waitingFor = s.players.filter(p => !p.waiting && !p.drowned && !p.chosen && p.playerId !== me.playerId);
  const selected = picked ?? s.yourChoice;
  const changing = picked !== null && s.yourChoice !== null && picked !== s.yourChoice;
  const names = waitingFor.length > 2 ? `${waitingFor.length} players` : waitingFor.map(p => p.nickname).join(' and ');
  const message = me.drowned ? 'You drowned. Watch the others until the next round.'
    : s.paused ? 'Paused. Your cards are safe.'
      : changing ? `Swap your ${s.yourChoice} for ${picked}?`
        : s.yourChoice !== null ? `You played ${s.yourChoice}. Waiting for ${names || 'the flip'}…`
          : picked !== null ? 'Ready? Nobody sees it until everyone has played.' : 'Pick your weather card.';
  return <section className="pv-hand" aria-label="Your hand">
    <p className="pv-prompt" role="status">{message}</p>
    <div className="pv-cards" data-count={s.turnsInRound}>
      {s.yourHand.map(card => <button key={card} type="button" className={`pv-pick ${selected === card ? 'is-picked' : ''} ${s.yourChoice === card ? 'is-played' : ''}`}
        aria-pressed={selected === card} aria-label={weatherLabel(card)} disabled={!open || busy}
        onClick={() => setPicked(card === s.yourChoice ? null : card)}>
        <WeatherCard card={card} />
      </button>)}
    </div>
    {open && <button type="button" className="pv-primary pv-play" disabled={busy || picked === null}
      onClick={async () => { if (picked !== null && await play(picked)) setPicked(null); }}>
      {busy ? 'Sending…' : changing ? `Swap to ${picked}` : picked !== null ? `Play ${picked}` : s.yourChoice !== null ? `${s.yourChoice} is in ✓` : 'Play card'}
    </button>}
    {!me.drowned && s.turn === 1 && s.yourChoice === null && <p className="pv-fine pv-hand-note"><Lifebuoy size={14} /> This hand is worth {handBuoys(s.yourHand)} lifebuoys. Higher numbers take water.</p>}
  </section>;
}
