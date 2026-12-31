import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { adminReauthorize, ApiError, createGame } from '../api';
import { loadOverrideToken, saveOverrideToken } from '../lib/adminSession';
import { saveSession } from '../lib/session';
import { DEFAULT_WIKI_SETTINGS } from '../../../shared/wikipediaRace';
import PasswordPromptDialog from './PasswordPromptDialog';
import '../wikipediaRace.css';

export default function WikipediaRaceHome() {
  const navigate = useNavigate();
  const [nickname, setNickname] = useState(''), [code, setCode] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const [override, setOverride] = useState(false), [password, setPassword] = useState('');
  const create = async (token?: string | null) => {
    const r = await createGame({ gameType: 'wikipedia-race', hostNickname: nickname.trim(), settings: DEFAULT_WIKI_SETTINGS, overrideToken: token ?? undefined });
    saveSession({ gameId: r.gameId, playerId: r.playerId, playerToken: r.playerToken, hostToken: r.hostToken, role: 'HOST' }); navigate(`/g/${r.gameId}`);
  };
  const submit = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setError('');
    try { await create(loadOverrideToken()); }
    catch (e) { if (e instanceof ApiError && e.code === 'LIMIT_NEAR') setOverride(true); else setError(e instanceof Error ? e.message : 'Connection failed'); }
    finally { setBusy(false); }
  };
  return <main className="wiki page"><section className="wiki-home wiki-panel">
    <Link className="wiki-back" to="/">← All games</Link>
    <div className="wiki-home-mark" aria-hidden="true">W<span>↗</span></div>
    <p className="wiki-kicker">A rabbit hole. A finish line.</p><h1>Wikipedia<br /><em>Race.</em></h1>
    <p className="wiki-intro">From Einstein to the Moon.<br />The whole world is a few links away.</p>
    <div className="wiki-example" aria-hidden="true"><span>Albert Einstein</span><i>↗</i><span>Physics</span><i>↗</i><span className="wiki-goal">Moon ⚑</span></div>
    <form className="wiki-create" onSubmit={submit}><label>Your nickname<input className="input" autoComplete="nickname" maxLength={20} required value={nickname} onChange={e => setNickname(e.target.value)} /></label><button className="primary" disabled={busy}>{busy ? 'Opening the world…' : 'Create Wikipedia Race lobby →'}</button></form>
    <p className="wiki-muted">1–12 explorers · English & Deutsch · Free to play</p>
    <form className="wiki-join" onSubmit={e => { e.preventDefault(); navigate(`/g/${code}`); }}><label>Have a room code?<input className="input" aria-label="Room code" inputMode="numeric" pattern="[0-9]{4}" maxLength={4} required value={code} onChange={e => setCode(e.target.value.replace(/\D/g, ''))} /></label><button className="secondary">Join race</button></form>
    {error && <p className="error" role="alert">{error}</p>}
    <details className="wiki-rules"><summary>The world is your racetrack. Here’s how.</summary><p>Everyone starts on the same real Wikipedia article. Reach the destination by following article links. Each move is one click. Same-page references and section links are free.</p><p>Race for speed, find the shortest route, or play a tournament. Search, external links, and manual article jumps are unavailable. Return by following a link, or enable counted backtracking in the lobby.</p><p>After the race, compare everyone’s routes in an animated replay. You can also play alone as a time trial.</p></details>
    <p className="wiki-muted">Powered by real Wikipedia articles. An independent, noncommercial game; not affiliated with Wikimedia.</p>
    {override && <PasswordPromptDialog title="Usage limit override" message="Enter the admin password to create this lobby near the configured free-tier limit." password={password} loading={busy} error={error || null} onPasswordChange={setPassword} onClose={() => setOverride(false)} onSubmit={async () => { setBusy(true); setError(''); try { const r = await adminReauthorize(password); saveOverrideToken(r.token); await create(r.token); } catch (e) { setError(e instanceof Error ? e.message : 'Could not create lobby'); } finally { setBusy(false); } }} />}
  </section></main>;
}
