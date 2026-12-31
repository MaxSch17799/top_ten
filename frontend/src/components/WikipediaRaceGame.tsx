import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { BACKEND_BASE, joinGame, request } from '../api';
import { loadSessionForGame, saveSession } from '../lib/session';
import type { SessionData } from '../lib/types';
import { useGameConnection } from '../hooks/useGameConnection';
import { useRoomCommand } from '../hooks/useRoomCommand';
import { wikiTime, type WikiAction, type WikiArticle, type WikiView } from '../../../shared/wikipediaRace';
import ArticleReader from '../games/wikipedia-race/ArticleReader';
import Settings from '../games/wikipedia-race/Settings';
import Replay from '../games/wikipedia-race/Replay';
import AddPlayerPanel from './AddPlayerPanel';
import '../wikipediaRace.css';

function Race({ s, receivedAt, token, busy, act }: { s: WikiView; receivedAt: number; token: string; busy: boolean; act(type: WikiAction['type'], extra?: Partial<WikiAction>): Promise<boolean> }) {
  const [clock, setClock] = useState(Date.now), [article, setArticle] = useState<WikiArticle | null>(null), [error, setError] = useState(''), [retry, setRetry] = useState(0);
  const me = s.players.find(p => p.playerId === s.yourPlayerId)!;
  const page = s.current ?? s.start, signature = `${s.settings.language}:${page?.revision ?? ''}`;
  const serverNow = s.serverNow + Math.max(0, clock - receivedAt);
  const elapsed = s.elapsedMs + (s.paused || s.phase === 'COUNTDOWN' ? 0 : Math.max(0, clock - receivedAt));
  const countdown = Math.max(0, Math.ceil(((s.startAt ?? serverNow) - serverNow) / 1000));
  const ready = article?.revision === page?.revision && article?.language === s.settings.language;
  const stopped = me.finishedMs !== null || me.stopped;
  const follow = useCallback((title: string) => { void act('navigate', { title, sequence: s.sequence }); }, [act, s.sequence]);
  useEffect(() => { const interval = window.setInterval(() => setClock(Date.now()), 100); return () => clearInterval(interval); }, []);
  useEffect(() => {
    const controller = new AbortController();
    void request<WikiArticle>(`${BACKEND_BASE}/api/game/${s.gameId}/article`, { headers: { Authorization: `Bearer ${token}` }, signal: controller.signal }).then(a => { if (!controller.signal.aborted) { setArticle(a); setError(''); } }).catch(e => { if (!controller.signal.aborted) setError(e instanceof Error ? e.message : 'Could not load article'); });
    return () => controller.abort();
  }, [signature, s.gameId, token, retry]);
  return <>
    <div className="wiki-racebar"><div className="wiki-destination"><small>YOUR DESTINATION</small><strong>⚑ {s.target?.title}</strong></div><div className="wiki-race-stat"><small>{s.paused ? 'PAUSED' : 'REMAINING'}</small><strong role="timer">{wikiTime(Math.max(0, s.settings.timeLimitSeconds * 1000 - elapsed))}</strong></div><div className="wiki-race-stat"><small>CLICKS</small><strong>{me.clicks}{s.settings.maxClicks ? `/${s.settings.maxClicks}` : ''}</strong></div>
      {me.role === 'HOST' && <details className="wiki-host-menu"><summary aria-label="Host race controls">···</summary><div>{s.phase === 'RACING' && <button className="secondary" disabled={busy} onClick={e => { e.currentTarget.closest('details')!.open = false; void act(s.paused ? 'resume' : 'pause'); }}>{s.paused ? 'Resume race' : 'Pause race'}</button>}<button className="secondary" disabled={busy} onClick={() => void act('endRound')}>End round</button></div></details>}
    </div>
    <div className="wiki-live" aria-label="Live race progress" aria-live="polite">{s.players.map(p => <span key={p.playerId} className={p.finishedMs !== null ? 'is-finished' : ''}>{p.finishedMs !== null ? '⚑' : !p.connected ? '○' : '●'} {p.nickname}{p.playerId === s.yourPlayerId ? ' (you)' : ''}{p.finishedMs !== null ? ` · ${wikiTime(p.finishedMs)}${s.settings.mode === 'shortest' || s.settings.mode === 'tournament' && s.settings.tournamentScoring === 'shortest' ? ' · provisional' : ` · #${p.place}`}` : ''}</span>)}</div>
    {s.phase === 'COUNTDOWN' ? <section className="wiki-countdown wiki-panel" aria-live="polite"><p className="wiki-kicker">Find your first connection</p><h2>{s.start?.title} <span>→</span> {s.target?.title}</h2><div className="wiki-count" key={countdown}>{countdown || 'GO'}</div><p>Everyone begins together. Follow article links to reach the destination.</p>{!ready && <p className="wiki-muted">Loading your starting article…</p>}</section> : <>
      {s.paused && <div className="wiki-notice" role="status">The host paused the race. The clock and navigation will resume together.</div>}
      {stopped && <div className="wiki-finish" role="status"><span>{me.finishedMs !== null ? '⚑ Destination reached!' : 'Click limit reached'}</span><strong>{wikiTime(me.finishedMs ?? elapsed)} · {me.clicks} clicks</strong><p>Watch the finishers above. Everyone’s routes unlock when the round ends.</p></div>}
      <div className="wiki-reading-tools"><span>{busy ? 'Following your connection…' : 'Follow blue article links. Section links are free.'}</span>{s.settings.allowBack && <button className="secondary" disabled={busy || s.paused || stopped || !s.canBack} onClick={() => void act('back', { sequence: s.sequence })}>← Back · +1 click</button>}</div>
      {error && <div className="wiki-notice" role="alert">{error} <button className="secondary" onClick={() => setRetry(n => n + 1)}>Retry article</button></div>}
      {ready && article ? <ArticleReader article={article} disabled={s.paused || stopped || busy} loading={busy} navigate={follow} /> : <div className="wiki-reader wiki-loading" role="status"><div className="wiki-skeleton" /><div className="wiki-skeleton" /><p>Opening {page?.title}…</p></div>}
      <details className="wiki-rules wiki-own-route"><summary>Your route · {s.sequence} clicks · {wikiTime(elapsed)}</summary><ol>{s.route.map((v, i) => <li key={i}>{v.title} <small>· {wikiTime(v.enteredMs)}</small></li>)}</ol></details>
    </>}
  </>;
}

function Results({ s }: { s: WikiView }) {
  const [selectedRound, setSelectedRound] = useState(s.results.at(-1)?.round ?? 1);
  const round = s.results.find(r => r.round === selectedRound) ?? s.results.at(-1);
  if (!round) return <section className="wiki-panel"><h2>Game ended</h2><p>{s.message}</p></section>;
  const winner = round.results.find(r => r.place === 1), finished = round.results.filter(r => r.finishedMs !== null);
  const fastest = [...finished].sort((a, b) => a.finishedMs! - b.finishedMs!)[0], shortest = [...finished].sort((a, b) => a.clicks - b.clicks)[0];
  const standings = [...s.players].sort((a, b) => b.total - a.total);
  return <>
    <section className="wiki-results-hero wiki-panel"><span className="wiki-kicker">{s.settings.mode === 'tournament' ? `Race ${round.round} of ${s.settings.rounds}` : 'A world well travelled'}</span><h1>{winner ? `${winner.nickname} found the way.` : 'The scenic route wins today.'}</h1><p>{round.start.title} <span>→</span> {round.target.title}</p><span className="wiki-muted">{s.message} · {finished.length}/{round.results.length} reached the destination</span></section>
    {s.settings.mode === 'tournament' && <section className="wiki-panel"><h2>{s.phase === 'COMPLETED' ? 'Tournament standings' : 'Overall standings'}</h2><div className="wiki-standings">{standings.map((p, i) => <div key={p.playerId}><span>{i + 1}. {p.nickname}{p.total === standings[0].total && s.phase === 'COMPLETED' ? ' ♛' : ''}</span><strong>{p.total} pts</strong></div>)}</div><p className="wiki-muted">Each race: 5 / 3 / 2 / 1 points for places 1–4. Equal metrics share a place.</p></section>}
    <section className="wiki-panel"><div className="wiki-results-heading"><h2>The finish line</h2>{s.results.length > 1 && <label>Race<select aria-label="Race" value={round.round} onChange={e => setSelectedRound(Number(e.target.value))}>{s.results.map(r => <option key={r.round} value={r.round}>Race {r.round}</option>)}</select></label>}</div>
      <div className="wiki-table-scroll"><table className="wiki-scoreboard"><thead><tr><th>Place</th><th>Explorer</th><th>Time</th><th>Clicks</th><th>Articles</th><th>Status</th></tr></thead><tbody>{round.results.map(r => <tr key={r.playerId} className={r.place === 1 ? 'is-winner' : ''}><td>{r.place === null ? '—' : `#${r.place}`}</td><th>{r.nickname}{r.playerId === s.yourPlayerId ? ' (you)' : ''}</th><td>{wikiTime(r.elapsedMs)}</td><td>{r.clicks}</td><td>{new Set(r.route.map(v => v.pageId)).size}<small> / {r.route.length} visits</small></td><td>{r.finishedMs !== null ? 'Finished ⚑' : 'Unfinished'}</td></tr>)}</tbody></table></div>
      {fastest && shortest && <div className="wiki-awards"><span>↗ Fastest: <strong>{fastest.nickname} · {wikiTime(fastest.finishedMs!)}</strong></span><span>⌁ Fewest clicks: <strong>{shortest.nickname} · {shortest.clicks}</strong></span></div>}
    </section><Replay key={`${s.generation}-${round.round}`} round={round} />
  </>;
}

export default function WikipediaRaceGame({ gameId }: { gameId: string; display?: boolean }) {
  const [session, setSession] = useState<SessionData | null>(() => loadSessionForGame(gameId));
  const [nickname, setNickname] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState(''), [invite, setInvite] = useState(false);
  const { state: s, receivedAt, wsStatus, lastError, requestState } = useGameConnection<WikiView>({ gameId, playerToken: session?.playerToken });
  const { send, retry } = useRoomCommand<WikiAction>({ gameId, token: session?.playerToken, refresh: requestState, setBusy, setError });
  const act = async (type: WikiAction['type'], extra: Partial<WikiAction> = {}) => s ? send({ type, requestId: crypto.randomUUID(), generation: s.generation, round: s.round, revision: s.revision, ...extra }) : false;
  const join = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setError('');
    try { const r = await joinGame(gameId, nickname); const next: SessionData = { gameId, playerId: r.playerId, playerToken: r.playerToken, role: 'PLAYER' }; saveSession(next); setSession(next); }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not join'); } finally { setBusy(false); }
  };
  if (!session) return <main className="wiki page"><section className="wiki-panel wiki-join-screen"><Link className="wiki-back" to="/wikipedia-race">← Wikipedia Race</Link><p className="wiki-kicker">Your next connection starts here</p><h1>Join the expedition.</h1><p>Room {gameId}</p><form onSubmit={join}><label>Your nickname<input className="input" required maxLength={20} autoComplete="nickname" value={nickname} onChange={e => setNickname(e.target.value)} /></label><button className="primary" disabled={busy}>{busy ? 'Joining…' : 'Join race →'}</button></form>{error && <p className="error" role="alert">{error}</p>}</section></main>;
  if (!s) return <main className="wiki page"><section className="wiki-panel"><h1>Finding your expedition…</h1>{lastError && <p role="alert">{lastError}</p>}<button className="secondary" onClick={() => void requestState()}>Reconnect</button><Link className="wiki-back" to="/">All games</Link></section></main>;
  const host = s.players.find(p => p.playerId === s.yourPlayerId)?.role === 'HOST', racing = ['COUNTDOWN', 'RACING'].includes(s.phase), lobby = ['LOBBY', 'READY'].includes(s.phase);
  return <main className={`wiki wiki-game ${racing ? 'wiki-is-racing' : ''}`}>
    <header className="wiki-room-header"><Link to="/" aria-label="All games" className="wiki-brand">W<span>↗</span><small>WIKIPEDIA RACE</small></Link><div><span className={`wiki-connection ${wsStatus === 'open' ? 'is-online' : ''}`} title={wsStatus === 'open' ? 'Live connection' : 'Reconnecting; polling is available'}>●</span><span>ROOM <strong>{gameId}</strong></span>{s.settings.mode === 'tournament' && <span> · {s.round}/{s.settings.rounds}</span>}</div>{lobby && <button className="secondary" onClick={() => setInvite(true)}>Invite friends ↗</button>}</header>
    {(error || lastError) && <div className="wiki-notice" role="alert">{error || lastError}{retry && <button className="secondary" disabled={busy} onClick={() => void send(retry)}>Retry same action</button>}</div>}
    {lobby && <div className="wiki-lobby-layout"><section className="wiki-panel"><p className="wiki-kicker">Bring a little curiosity</p><h1>All roads lead<br />somewhere.</h1><p className="wiki-muted">Follow real links. Find surprising connections. Get there together.</p><div className="wiki-roster">{s.players.map((p, i) => <div key={p.playerId}><span className="wiki-avatar">{String(i + 1).padStart(2, '0')}</span><span>{p.nickname}<small>{p.role === 'HOST' ? 'Host & explorer' : p.connected ? 'Ready to explore' : 'Reconnecting'}</small></span><i className={p.connected ? 'is-online' : ''}>●</i></div>)}</div><p className="wiki-muted">{s.players.length}/12 explorers · Solo time trials welcome</p><button className="secondary" onClick={() => setInvite(true)}>Share link & QR code</button>
      {s.phase === 'READY' && <div className="wiki-challenge"><p className="wiki-kicker">The route is yours to discover</p><div><span>START</span><h2>{s.start?.title}</h2></div><b>↓</b><div><span>DESTINATION</span><h2>⚑ {s.target?.title}</h2></div><p>{s.message}</p></div>}
      <div className="wiki-actions">{host ? <><button className="primary" disabled={busy} onClick={() => void act(s.phase === 'READY' ? 'start' : 'prepare')}>{busy ? 'Checking real Wikipedia articles…' : s.phase === 'READY' ? 'Start the countdown →' : 'Prepare challenge →'}</button>{s.phase === 'READY' && <button className="secondary" disabled={busy} onClick={() => void act('prepare')}>Choose another challenge</button>}</> : <p className="wiki-muted">The host is preparing your race. You’ll all start together.</p>}</div>
    </section><section className="wiki-panel">{host ? <Settings key={JSON.stringify(s.settings)} settings={s.settings} busy={busy} save={settings => void act('settings', { settings })} /> : <><h2>The expedition plan</h2><p>{s.settings.mode === 'shortest' ? 'Shortest Path' : s.settings.mode === 'tournament' ? 'Tournament' : 'Sprint Race'} · {s.settings.language === 'en' ? 'English' : 'German'} Wikipedia · {s.settings.timeLimitSeconds / 60} minutes</p><p>The host controls the settings. Rules lock when the countdown begins.</p></>}
      <details className="wiki-rules"><summary>Navigation rules</summary><p>Blue article links are legal moves. Disambiguation pages and repeat visits are allowed. Section and reference anchors scroll freely. External links, search, categories, and utility pages are excluded. Every move is checked by the server.</p><p>{s.settings.allowBack ? 'The Back button costs one additional click.' : 'Backtracking requires a link from the current article.'} Refreshing restores your current article; the timer continues. The host may pause or end a race.</p></details></section></div>}
    {racing && <Race key={`${s.generation}-${s.round}`} s={s} receivedAt={receivedAt} token={session.playerToken} busy={busy} act={act} />}
    {['RESULTS', 'COMPLETED'].includes(s.phase) && <Results key={`${s.generation}-${s.round}`} s={s} />}
    {host && <footer className="wiki-host-tools"><span>HOST CONTROLS</span>{s.phase === 'RESULTS' && <button className="primary" disabled={busy} onClick={() => void act('next')}>Prepare next race →</button>}{['RESULTS', 'COMPLETED'].includes(s.phase) && <button className="secondary" disabled={busy} onClick={() => void act('restart')}>New game · same friends</button>}{s.phase !== 'COMPLETED' && <button className="ghost" disabled={busy} onClick={() => { if (window.confirm('End this game for everyone? Current routes will be saved.')) void act('end'); }}>End game</button>}</footer>}
    {invite && <AddPlayerPanel gameCode={gameId} joinUrl={`${window.location.origin}/g/${gameId}`} onClose={() => setInvite(false)} />}
  </main>;
}
