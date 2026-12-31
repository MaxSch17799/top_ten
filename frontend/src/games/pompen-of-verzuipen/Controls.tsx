import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  REVEAL_CHOICES, STALLED_TURN_MS, TURN_TIMER_CHOICES, type PompenSettings, type PompenView,
} from '../../../../shared/pompenOfVerzuipen';

export type Act = (type: string, payload?: Record<string, unknown>) => Promise<boolean>;

function useNow(interval: number) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => { const t = window.setInterval(() => setNow(Date.now()), interval); return () => clearInterval(t); }, [interval]);
  return now;
}

/** Counts against the server clock so a skewed phone clock cannot mislead. */
export function Countdown({ s, at, receivedAt, label }: { s: PompenView; at: number | null; receivedAt: number; label: string }) {
  const now = useNow(250);
  if (at === null) return null;
  const left = s.paused ? at - s.serverNow : at - s.serverNow - Math.max(0, now - receivedAt);
  return <span className="pv-countdown" role="timer">{label} {Math.max(0, Math.ceil(left / 1000))}s</span>;
}

/** Lets the table move on when a phone is gone or someone has stopped paying attention. */
export function Unstick({ s, act, busy, receivedAt }: { s: PompenView; act: Act; busy: boolean; receivedAt: number }) {
  const now = useNow(1000);
  const [confirm, setConfirm] = useState<string | null>(null);
  if (s.phase !== 'PLAY' || s.paused) return null;
  const stalled = s.serverNow - s.turnStartedAt + Math.max(0, now - receivedAt) >= STALLED_TURN_MS;
  const stuck = s.players.filter(p => !p.waiting && !p.drowned && !p.chosen && !p.auto && p.playerId !== s.yourPlayerId && (!p.connected || stalled));
  if (!stuck.length) return null;
  return <section className="pv-panel pv-unstick" aria-label="Waiting on someone">
    {stuck.map(p => <div key={p.playerId}>
      <span><b>{p.nickname}</b> {p.connected ? 'has not picked for a minute.' : 'is offline.'}</span>
      {confirm === p.playerId
        ? <button type="button" className="pv-primary" disabled={busy} onClick={async () => { if (await act('autoplay', { playerId: p.playerId })) setConfirm(null); }}>Yes, play a random card</button>
        : <button type="button" className="pv-secondary" disabled={busy} onClick={() => setConfirm(p.playerId)}>Play for {p.nickname}</button>}
    </div>)}
  </section>;
}

export function Settings({ settings, act, busy }: { settings: PompenSettings; act: Act; busy: boolean }) {
  const change = (patch: Partial<PompenSettings>) => void act('settings', { settings: { ...settings, ...patch } });
  return <div className="pv-settings">
    <label><span>Turn timer</span><select value={settings.turnSeconds} disabled={busy} onChange={e => change({ turnSeconds: Number(e.target.value) })}>
      {TURN_TIMER_CHOICES.map(v => <option key={v} value={v}>{v ? `${v} seconds` : 'Off'}</option>)}
    </select></label>
    <label><span>Flipped cards stay up</span><select value={settings.revealSeconds} disabled={busy} onChange={e => change({ revealSeconds: Number(e.target.value) })}>
      {REVEAL_CHOICES.map(v => <option key={v} value={v}>{v ? `${v} seconds` : 'Until the host continues'}</option>)}
    </select></label>
    <label className="pv-check"><input type="checkbox" checked={settings.autoNextRound} disabled={busy} onChange={e => change({ autoNextRound: e.target.checked })} /><span>Deal the next round automatically</span></label>
  </div>;
}

export function JoinQr({ url, code }: { url: string; code: string }) {
  const [image, setImage] = useState('');
  useEffect(() => { void QRCode.toDataURL(url, { margin: 1, width: 360, color: { dark: '#10283a', light: '#fff8e7' } }).then(setImage); }, [url]);
  return <figure className="pv-qr">{image && <img src={image} alt="Join link QR code" />}<figcaption>Room <b>{code}</b></figcaption></figure>;
}

const CONFIRM: Record<string, string> = {
  restart: 'Deal a brand new game with the same crew? Scores are cleared.',
  lobby: 'Go back to the lobby? This game and its scores are cleared.',
  end: 'End the game now? No winner is declared.',
};

export function HostMenu({ s, act, busy }: { s: PompenView; act: Act; busy: boolean }) {
  const [confirm, setConfirm] = useState<string | null>(null);
  const running = s.phase === 'PLAY' || s.phase === 'REVEAL' || s.phase === 'ROUND_END';
  return <details className="pv-panel pv-host"><summary>Host controls</summary>
    <div className="pv-buttons">
      {running && <button type="button" className="pv-secondary" disabled={busy} onClick={() => void act(s.paused ? 'resume' : 'pause')}>{s.paused ? 'Resume game' : 'Pause game'}</button>}
      {s.displayUrl && <a className="pv-secondary" href={s.displayUrl} target="_blank" rel="noopener noreferrer">Open TV display ↗</a>}
      {s.phase !== 'LOBBY' && <>
        <button type="button" className="pv-secondary" disabled={busy} onClick={() => setConfirm('restart')}>Restart game</button>
        <button type="button" className="pv-secondary" disabled={busy} onClick={() => setConfirm('lobby')}>Return to lobby</button>
      </>}
      {s.phase !== 'COMPLETED' && s.phase !== 'LOBBY' && <button type="button" className="pv-secondary" disabled={busy} onClick={() => setConfirm('end')}>End game</button>}
    </div>
    {confirm && <div className="pv-confirm" role="alertdialog" aria-label="Confirm"><p>{CONFIRM[confirm]}</p><div className="pv-buttons">
      <button type="button" className="pv-primary" disabled={busy} onClick={async () => { if (await act(confirm)) setConfirm(null); }}>Yes, do it</button>
      <button type="button" className="pv-secondary" onClick={() => setConfirm(null)}>Cancel</button>
    </div></div>}
    {s.phase !== 'LOBBY' && <Settings settings={s.settings} act={act} busy={busy} />}
    {s.players.some(p => p.waiting) && <div className="pv-waiting-list">{s.players.filter(p => p.waiting).map(p => <p key={p.playerId}>
      <span>{p.nickname} joins next game</span><button type="button" className="pv-secondary" disabled={busy} onClick={() => void act('remove', { playerId: p.playerId })}>Remove</button>
    </p>)}</div>}
  </details>;
}
