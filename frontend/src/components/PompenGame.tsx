import { useState, useSyncExternalStore, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { MAX_PLAYERS, MIN_PLAYERS, tableShape, type PompenAction, type PompenView } from '../../../shared/pompenOfVerzuipen';
import { joinGame } from '../api';
import { useGameConnection } from '../hooks/useGameConnection';
import { useRoomCommand } from '../hooks/useRoomCommand';
import { forgetSessionForGame, loadSessionForGame, saveSession } from '../lib/session';
import type { SessionData } from '../lib/types';
import AddPlayerPanel from './AddPlayerPanel';
import { Countdown, HostMenu, JoinQr, Settings, Unstick, type Act } from '../games/pompen-of-verzuipen/Controls';
import Hand from '../games/pompen-of-verzuipen/Hand';
import Rules from '../games/pompen-of-verzuipen/Rules';
import { Crew, Results, Reveal, Tides } from '../games/pompen-of-verzuipen/Table';
import { seated } from '../games/pompen-of-verzuipen/helpers';
import { useFeedback } from '../games/pompen-of-verzuipen/feedback';
import '../pompen.css';

/** A display link carries its read-only token in the fragment, so it never reaches server logs. */
function displayCapability(gameId: string) {
  const key = `pompen-display-${gameId}`;
  const fromLink = new URLSearchParams(location.hash.slice(1)).get('token');
  try { if (fromLink) sessionStorage.setItem(key, fromLink); return fromLink ?? sessionStorage.getItem(key) ?? undefined; }
  catch { return fromLink ?? undefined; }
}

const onResize = (changed: () => void) => { window.addEventListener('resize', changed); return () => window.removeEventListener('resize', changed); };
/**
 * The compact table keeps boats and cards on screen together. It follows the height that is
 * actually visible (browser bars take a large bite), and five or six boats need two rows.
 */
function useTight(boats: number) {
  return useSyncExternalStore(onResize, () => innerHeight < 500 || (innerWidth < 640 && innerHeight < (boats > 4 ? 900 : 760)));
}

function Lobby({ s, gameId, act, busy, display, invite }: { s: PompenView; gameId: string; act: Act; busy: boolean; display: boolean; invite(): void }) {
  const host = !display && s.yourRole === 'HOST';
  const crew = seated(s), short = MIN_PLAYERS - crew.length;
  const move = (from: number, to: number) => {
    const order = crew.map(p => p.playerId);
    [order[from], order[to]] = [order[to], order[from]];
    void act('reorder', { order });
  };
  return <section className="pv-lobby">
    <h1>{display ? 'Climb aboard' : short > 0 ? 'Gathering the crew' : 'Ready to sail'}</h1>
    {display && <JoinQr url={`${location.origin}/g/${gameId}`} code={gameId} />}
    <ol className="pv-roster" aria-label="Crew">{crew.map((p, i) => <li key={p.playerId}>
      <span className={`pv-dot ${p.connected ? 'is-online' : ''}`} aria-hidden="true" />
      <strong>{p.nickname}</strong>
      <small>{p.role === 'HOST' ? 'Host' : p.connected ? 'Aboard' : 'Offline'}</small>
      {host && <span className="pv-seat-tools">
        <button type="button" aria-label={`Move ${p.nickname} up`} disabled={busy || i === 0} onClick={() => move(i, i - 1)}>↑</button>
        <button type="button" aria-label={`Move ${p.nickname} down`} disabled={busy || i === crew.length - 1} onClick={() => move(i, i + 1)}>↓</button>
        {p.role === 'HOST' ? <span className="pv-seat-gap" />
          : <button type="button" aria-label={`Remove ${p.nickname}`} disabled={busy} onClick={() => void act('remove', { playerId: p.playerId })}>×</button>}
      </span>}
    </li>)}</ol>
    <p className="pv-fine">{crew.length} of {MAX_PLAYERS} · hands pass down this list{crew.length >= MIN_PLAYERS ? ` · ${tableShape(crew.length).handSize} cards each` : ''}</p>
    {!display && <>
      <div className="pv-buttons">
        <button type="button" className="pv-secondary" onClick={invite}>Invite / QR code</button>
        {host && <button type="button" className="pv-primary" disabled={busy || short > 0} onClick={() => void act('start')}>{short > 0 ? `Need ${short} more` : 'Deal the cards'}</button>}
      </div>
      {!host && <p className="pv-fine">The host deals when everyone is aboard.</p>}
      {host && <details className="pv-panel"><summary>Game settings</summary><Settings settings={s.settings} act={act} busy={busy} /></details>}
      <details className="pv-panel"><summary>How to play</summary><Rules /></details>
      {host && <HostMenu s={s} act={act} busy={busy} />}
    </>}
  </section>;
}

export default function PompenGame({ gameId, display = false }: { gameId: string; display?: boolean }) {
  const [session, setSession] = useState<SessionData | null>(() => display ? null : loadSessionForGame(gameId));
  const [displayToken] = useState(() => display ? displayCapability(gameId) : undefined);
  const token = display ? displayToken : session?.playerToken;
  const { state: s, wsStatus, lastError, requestState, receivedAt } = useGameConnection<PompenView>({ gameId, playerToken: token });
  const [nickname, setNickname] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState(''), [invite, setInvite] = useState(false);
  const { send, retry } = useRoomCommand<PompenAction>({ gameId, token: display ? undefined : session?.playerToken, refresh: requestState, setBusy, setError });
  const { sound, toggle } = useFeedback(s);
  const tight = useTight(s ? seated(s).length : 0);
  const act: Act = async (type, payload = {}) => s
    ? send({ id: crypto.randomUUID(), type, payload, generation: s.generation, round: s.round, turn: s.turn }) : false;

  const join = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setError('');
    try {
      const r = await joinGame(gameId, nickname.trim());
      const value: SessionData = { gameId, playerId: r.playerId, playerToken: r.playerToken, role: 'PLAYER' };
      saveSession(value); setSession(value);
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Could not join'); }
    finally { setBusy(false); }
  };

  const lostSeat = !display && !!session && /session is missing/i.test(lastError ?? '');
  if (!display && (!session || lostSeat)) return <main className="pv pv-entry">
    <section className="pv-panel pv-welcome">
      <Link to="/">← All games</Link>
      <p className="pv-eyebrow">Room {gameId}</p>
      <h1>Pompen of verzuipen</h1>
      {lostSeat ? <>
        <p>This phone no longer has a seat here. You may have been removed from the lobby.</p>
        <button type="button" className="pv-primary" onClick={() => { forgetSessionForGame(gameId); setSession(null); }}>Join again</button>
      </> : <form onSubmit={join}>
        <label><span>Your nickname</span><input autoComplete="nickname" required maxLength={20} value={nickname} onChange={e => setNickname(e.target.value)} /></label>
        <button className="pv-primary" disabled={busy}>Join the crew</button>
      </form>}
      {error && <p className="pv-error" role="alert">{error}</p>}
    </section>
  </main>;

  if (!s) return <main className="pv pv-entry"><section className="pv-panel pv-welcome">
    <p role="status">{lastError ?? (display && !token ? 'Open the TV display link from the host’s controls.' : 'Rowing to your table…')}</p>
    <button type="button" className="pv-secondary" onClick={() => void requestState()}>Retry connection</button>
    <Link to="/">All games</Link>
  </section></main>;

  const me = s.players.find(p => p.playerId === s.yourPlayerId);
  const host = !display && s.yourRole === 'HOST';
  const hostAway = !s.players.some(p => p.role === 'HOST' && p.connected);
  // Mirrors the server: the host drives, and anyone seated may while the host is away.
  const canDrive = host || (!display && hostAway && !!me && !me.waiting);
  const playing = !!me && !me.waiting && !display;
  const waitingFor = seated(s).filter(p => !p.drowned && !p.chosen && !p.auto).map(p => p.nickname);

  return <main className={`pv pv-game ${display ? 'pv-display' : tight ? 'pv-tight' : ''}`} data-phase={s.phase}>
    <header className="pv-header">
      <span className="pv-brand">Pompen <i>of</i> verzuipen<small>{display ? `Join with room ${gameId}` : `Room ${gameId}`}</small></span>
      {s.phase !== 'LOBBY' && <span className="pv-progress"><b>Round {s.round}/{s.totalRounds}</b><small>Turn {s.turn}/{s.turnsInRound}</small></span>}
      <span className="pv-header-tools">
        <button type="button" className="pv-icon" aria-pressed={sound} aria-label={sound ? 'Turn sound off' : 'Turn sound on'} onClick={toggle}>{sound ? '🔊' : '🔇'}</button>
        {display
          ? <button type="button" className="pv-icon" aria-label="Fullscreen" onClick={() => { if (document.fullscreenElement) void document.exitFullscreen(); else void document.documentElement.requestFullscreen().catch(() => setError('Fullscreen is unavailable in this browser.')); }}>⛶</button>
          : <Link className="pv-icon" to="/" aria-label="All games">⌂</Link>}
      </span>
    </header>

    {wsStatus !== 'open' && <p className="pv-notice" role="status">{lastError ?? 'Reconnecting… Your game is saved.'}</p>}
    {error && <div className="pv-notice pv-error" role="alert">{error}{retry && <button type="button" className="pv-secondary" onClick={() => void send(retry)}>Retry the same action</button>}</div>}
    {s.paused && <p className="pv-notice" role="status">Paused{host ? '' : ' by the host'}. Everything is saved.</p>}
    {hostAway && s.phase !== 'LOBBY' && s.phase !== 'COMPLETED' && canDrive && !host && <p className="pv-notice">The host is away. You can keep the game moving.</p>}
    {me?.waiting && <p className="pv-notice">You are aboard for the next game. Enjoy the view for now.</p>}

    {s.phase === 'LOBBY' && <Lobby s={s} gameId={gameId} act={act} busy={busy} display={display} invite={() => setInvite(true)} />}

    {s.phase === 'PLAY' && <>
      <Tides s={s} />
      <Countdown s={s} at={s.deadline} receivedAt={receivedAt} label="Random card in" />
    </>}

    {s.phase === 'REVEAL' && <>
      <Reveal s={s} />
      <div className="pv-continue">
        <Countdown s={s} at={s.advanceAt} receivedAt={receivedAt} label={s.turn >= s.turnsInRound ? 'Scores in' : 'Next turn in'} />
        {canDrive && <button type="button" className="pv-primary" disabled={busy || s.paused} onClick={() => void act('continue')}>Continue</button>}
        {!canDrive && s.advanceAt === null && <span>Waiting for the host to continue…</span>}
      </div>
    </>}

    {(s.phase === 'PLAY' || s.phase === 'REVEAL') && <Crew s={s} />}
    {s.phase === 'PLAY' && !playing && <p className="pv-waiting" role="status">{waitingFor.length ? `Waiting for ${waitingFor.join(', ')}` : 'Flipping…'}</p>}
    {s.phase === 'PLAY' && canDrive && <Unstick s={s} act={act} busy={busy} receivedAt={receivedAt} />}

    {(s.phase === 'ROUND_END' || s.phase === 'COMPLETED') && <>
      {s.lastTurn && !s.endedReason && <details className="pv-panel"><summary>Last flip</summary><Reveal s={s} /></details>}
      <Results s={s} />
      {s.phase === 'ROUND_END' && <div className="pv-continue">
        <p className="pv-fine">Every hand now moves one player on, with its lifebuoys.</p>
        <Countdown s={s} at={s.advanceAt} receivedAt={receivedAt} label="Dealing in" />
        {canDrive ? <button type="button" className="pv-primary" disabled={busy || s.paused} onClick={() => void act('next-round')}>Next round</button>
          : <span>Waiting for the host…</span>}
      </div>}
      {s.phase === 'COMPLETED' && host && <div className="pv-buttons">
        <button type="button" className="pv-primary" disabled={busy} onClick={() => void act('restart')}>Play again</button>
        <button type="button" className="pv-secondary" disabled={busy} onClick={() => void act('lobby')}>Back to lobby</button>
      </div>}
    </>}

    {s.phase !== 'LOBBY' && !display && <>
      {host && <HostMenu s={s} act={act} busy={busy} />}
      <details className="pv-panel"><summary>How to play</summary><Rules /></details>
    </>}

    {/* Kept last and stuck to the bottom edge so the cards stay under the thumb on small phones. */}
    {playing && s.phase === 'PLAY' && <Hand key={`${s.generation}-${s.round}-${s.turn}`} s={s} busy={busy} play={card => act('choose', { card })} />}

    {invite && <AddPlayerPanel gameCode={gameId} joinUrl={`${location.origin}/g/${gameId}`} onClose={() => setInvite(false)} />}
  </main>;
}
