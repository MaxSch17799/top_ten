import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { adminReauthorize, ApiError, createGame } from '../api';
import { loadOverrideToken, saveOverrideToken } from '../lib/adminSession';
import { saveSession } from '../lib/session';
import { DEFAULT_POMPEN_SETTINGS } from '../../../shared/pompenOfVerzuipen';
import { Tank, WaterCard, WeatherCard } from '../games/pompen-of-verzuipen/Art';
import Rules from '../games/pompen-of-verzuipen/Rules';
import PasswordPromptDialog from './PasswordPromptDialog';
import '../pompen.css';

export default function PompenHome() {
  const navigate = useNavigate();
  const [nickname, setNickname] = useState(''), [code, setCode] = useState(''), [busy, setBusy] = useState(false),
    [error, setError] = useState(''), [override, setOverride] = useState(false), [password, setPassword] = useState('');
  const create = async (token?: string | null) => {
    const r = await createGame({ gameType: 'pompen-of-verzuipen', hostNickname: nickname.trim(), settings: DEFAULT_POMPEN_SETTINGS, overrideToken: token ?? undefined });
    saveSession({ gameId: r.gameId, playerId: r.playerId, playerToken: r.playerToken, hostToken: r.hostToken, role: 'HOST' });
    navigate(`/g/${r.gameId}`);
  };
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setError('');
    try { await create(loadOverrideToken()); }
    catch (failure) {
      if (failure instanceof ApiError && failure.code === 'LIMIT_NEAR') setOverride(true);
      else setError(failure instanceof Error ? failure.message : 'Connection failed');
    } finally { setBusy(false); }
  };
  return <main className="pv pv-entry">
    <section className="pv-panel pv-welcome">
      <Link to="/">← All games</Link>
      <div className="pv-hero" aria-hidden="true">
        <WeatherCard card={7} /><Tank level={7} max={12} drowned={false} /><WeatherCard card={53} /><WaterCard level={9} max={12} />
      </div>
      <h1>Pompen of verzuipen</h1>
      <p className="pv-tagline">The water is rising. Keep your lifebuoys dry.</p>
      <form onSubmit={submit}>
        <label><span>Your nickname</span><input autoComplete="nickname" required maxLength={20} value={nickname} onChange={e => setNickname(e.target.value)} /></label>
        <button className="pv-primary" disabled={busy}>{busy ? 'Creating…' : 'Start a new boat'}</button>
      </form>
      <p className="pv-fine">3–6 players · a phone each · optional TV screen</p>
      <form className="pv-join" onSubmit={e => { e.preventDefault(); navigate(`/g/${code.trim()}`); }}>
        <label><span>Have a room code?</span><input inputMode="numeric" pattern="[0-9]{4}" required maxLength={4} value={code} onChange={e => setCode(e.target.value.replace(/\D/g, ''))} /></label>
        <button className="pv-secondary">Join</button>
      </form>
      {error && <p className="pv-error" role="alert">{error}</p>}
      <details className="pv-panel"><summary>How to play</summary><Rules /></details>
      <p className="pv-fine">A private fan-made table for Stefan Dorra’s card game <i>Land Unter</i>.<br />Original digital artwork.</p>
    </section>
    {override && <PasswordPromptDialog title="Usage limit override" message="Enter the admin password to create this lobby near the configured free-tier limit."
      password={password} loading={busy} error={error || null} onPasswordChange={setPassword} onClose={() => setOverride(false)} onSubmit={async () => {
        setBusy(true); setError('');
        try { const r = await adminReauthorize(password); saveOverrideToken(r.token); await create(r.token); setOverride(false); }
        catch (failure) { setError(failure instanceof Error ? failure.message : 'Could not create lobby'); }
        finally { setBusy(false); }
      }} />}
  </main>;
}
