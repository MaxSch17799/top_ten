import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode, type RefObject } from 'react';
import { BACKEND_BASE, request } from '../api';
import { useInterfaceLanguage } from '../hooks/useInterfaceLanguage';
import { LOGISTICS, LOGISTICS_TEXT, REACTIONS, REACTION_SYMBOLS } from '../../../shared/communication';
import { RoomConversation, type ConversationView } from './channel';
import { RoomConversationContext } from './context';
import './communication.css';

const QUIET = 'game-night-communication-quiet-v1';
const de: Record<string, string> = {
  Chat: 'Chat', Reactions: 'Reaktionen', 'Text chat': 'Textchat', 'Quiet mode': 'Ruhemodus', 'Room communication': 'Kommunikation im Raum',
  'Return to game': 'Zurück zum Spiel', 'Your action needed': 'Deine Aktion ist gefragt', 'Game continues': 'Das Spiel läuft weiter', Paused: 'Pausiert',
  Close: 'Schließen', Send: 'Senden', Message: 'Nachricht', 'New messages': 'Neue Nachrichten', 'No messages yet': 'Noch keine Nachrichten',
  'Sending…': 'Wird gesendet…', 'Retry same message': 'Dieselbe Nachricht erneut senden', 'Delivery unconfirmed': 'Zustellung unbestätigt',
  'Clear history': 'Verlauf leeren', 'Clear for everyone?': 'Für alle leeren?', Clear: 'Leeren', Cancel: 'Abbrechen',
  'Text chat is off by host': 'Der Host hat den Textchat ausgeschaltet', 'Reactions are off by host': 'Der Host hat Reaktionen ausgeschaltet',
  'Only logistical messages during this phase': 'In dieser Phase sind nur organisatorische Nachrichten möglich', 'Read-only participant': 'Nur Lesezugriff',
  'Room conversation has ended': 'Die Unterhaltung in diesem Raum ist beendet', 'Be right back': 'Bin gleich zurück', 'Connection trouble': 'Verbindungsprobleme',
  Ready: 'Bereit', 'Please explain the rules': 'Bitte erklärt die Regeln', happy: 'Fröhlich', laugh: 'Lachen', sad: 'Traurig', frustrated: 'Frustriert', celebrate: 'Feiern', applause: 'Applaus',
  'Reconnecting…': 'Verbindung wird wiederhergestellt…', 'Saved seat unavailable': 'Gespeicherter Platz nicht verfügbar',
  'Retry window ended; delivery remains unconfirmed': 'Das Wiederholungsfenster ist abgelaufen; die Zustellung bleibt unbestätigt',
  'Keep text as draft': 'Text als Entwurf behalten', Dismiss: 'Schließen',
  'Browser storage is unavailable. Please allow storage to forget this seat.': 'Der Browserspeicher ist nicht verfügbar. Bitte erlaube den Speicher, um diesen Platz zu vergessen.',
  'Forget this seat and try joining': 'Diesen Platz vergessen und erneut beitreten',
  'This forgets this room’s saved seat on this browser. Joining again may be unavailable once the game has started.': 'Der gespeicherte Platz dieses Raums wird in diesem Browser entfernt. Nach Spielbeginn ist ein erneuter Beitritt eventuell nicht möglich.',
};
function quietPreference() { try { return localStorage.getItem(QUIET) === 'true'; } catch { return false; } }
function transport<T>(path: string, init?: RequestInit) { return request<T>(`${BACKEND_BASE}${path}`, init); }

export default function RoomCommunications({ roomId, children, onForget }: { roomId: string; children: ReactNode; onForget(): void }) {
  const [channel] = useState(() => new RoomConversation(roomId, transport, quietPreference()));
  const gameRef = useRef<HTMLDivElement>(null);
  return <RoomConversationContext.Provider value={channel}>
    <CommunicationChrome channel={channel} gameRef={gameRef} onForget={onForget} />
    <div ref={gameRef}>{children}</div>
  </RoomConversationContext.Provider>;
}
function CommunicationChrome({ channel, gameRef, onForget }: { channel: RoomConversation; gameRef: RefObject<HTMLDivElement | null>; onForget(): void }) {
  const value = useSyncExternalStore(channel.subscribe, channel.getSnapshot);
  const [recoveryError, setRecoveryError] = useState('');
  const { language } = useInterfaceLanguage();
  const t = (text: string) => language === 'de' ? de[text] ?? text : text;
  if (value.sessionExpired) return <aside className="room-chat-recovery" role="alert"><strong>{t('Saved seat unavailable')}</strong>
    <p>{t('This forgets this room’s saved seat on this browser. Joining again may be unavailable once the game has started.')}</p>
    <button onClick={() => { try { onForget(); } catch { setRecoveryError('Browser storage is unavailable. Please allow storage to forget this seat.'); } }}>{t('Forget this seat and try joining')}</button>{recoveryError && <p>{t(recoveryError)}</p>}</aside>;
  if (!value.snapshot) return null;
  return <ConversationUI key={`${channel.roomId}:${value.snapshot.viewer.id}`} channel={channel} value={value} gameRef={gameRef} />;
}
function ConversationUI({ channel, value, gameRef }: { channel: RoomConversation; value: ConversationView; gameRef: RefObject<HTMLDivElement | null> }) {
  const { language } = useInterfaceLanguage(), t = (text: string) => language === 'de' ? de[text] ?? text : text;
  const s = value.snapshot!;
  const draftKey = `game-night-chat-draft-v1:${channel.roomId}:${s.viewer.id}`;
  const [draft, setDraft] = useState(() => { try { const saved = JSON.parse(sessionStorage.getItem(draftKey) ?? 'null'); return saved && Date.now() - saved.at < 86400000 ? String(saved.text) : ''; } catch { return ''; } });
  const [picker, setPicker] = useState(false), [clear, setClear] = useState(false), [atBottom, setAtBottom] = useState(true);
  const [clock, setClock] = useState(() => Date.now()), [viewport, setViewport] = useState(() => ({ height: window.visualViewport?.height ?? innerHeight, top: window.visualViewport?.offsetTop ?? 0, mobile: innerWidth <= 640 }));
  const launcher = useRef<HTMLButtonElement>(null), panel = useRef<HTMLElement>(null), log = useRef<HTMLDivElement>(null), input = useRef<HTMLTextAreaElement>(null);
  const readingPosition = useRef(0);
  useEffect(() => { try { if (draft) sessionStorage.setItem(draftKey, JSON.stringify({ text: draft, at: Date.now() })); else sessionStorage.removeItem(draftKey); } catch { /* Draft remains available in memory. */ } }, [draft, draftKey]);
  useEffect(() => {
    const resize = () => setViewport({ height: window.visualViewport?.height ?? innerHeight, top: window.visualViewport?.offsetTop ?? 0, mobile: innerWidth <= 640 });
    window.addEventListener('resize', resize); window.visualViewport?.addEventListener('resize', resize); window.visualViewport?.addEventListener('scroll', resize);
    return () => { window.removeEventListener('resize', resize); window.visualViewport?.removeEventListener('resize', resize); window.visualViewport?.removeEventListener('scroll', resize); };
  }, []);
  useEffect(() => { const timer = window.setInterval(() => { channel.expireEffects(Date.now()); if (value.open) setClock(Date.now()); }, 250); return () => clearInterval(timer); }, [channel, value.open]);
  useEffect(() => {
    const game = gameRef.current;
    if (game) game.inert = value.open && viewport.mobile;
    if (!value.open) return () => { if (game) game.inert = false; };
    const previous = document.activeElement;
    const fallback = launcher.current;
    const frame = requestAnimationFrame(() => { if (viewport.mobile) panel.current?.querySelector<HTMLButtonElement>('[data-close]')?.focus(); else input.current?.focus(); });
    return () => { cancelAnimationFrame(frame); if (game) game.inert = false; if (previous instanceof HTMLElement && previous.isConnected) previous.focus(); else fallback?.focus(); };
  }, [value.open, viewport.mobile, gameRef]);
  useEffect(() => { if (value.open && log.current) log.current.scrollTop = atBottom ? log.current.scrollHeight : readingPosition.current; }, [s.messages, value.open, atBottom]);
  const busy = !!value.pending;
  const send = async () => {
    if (!draft.trim() || busy) return;
    const submitted = draft; setDraft('');
    const ok = await channel.send({ type: 'text', text: submitted });
    if (!ok && !channel.getSnapshot().pending) setDraft(current => current || submitted);
  };
  const quiet = (enabled: boolean) => { channel.setQuiet(enabled); try { localStorage.setItem(QUIET, String(enabled)); } catch { /* Preference remains local for this visit. */ } };
  const pending = value.pending?.command;
  const countdown = s.deadline === null || s.paused ? '' : `${Math.max(0, Math.ceil((s.deadline - channel.serverTime(clock)) / 1000))}s`;
  const messages = s.messages.filter(message => message.at > channel.serverTime(clock) - 86400000);
  return <div className="room-chat">
    <div className="room-chat-toolbar" aria-label={t('Room communication')}>
      <button ref={launcher} type="button" aria-expanded={value.open} aria-controls="room-chat-panel" onClick={() => { channel.setOpen(!value.open); setPicker(false); }}>{t('Chat')}{value.unread > 0 && <span className="room-chat-badge">{Math.min(99, value.unread)}</span>}</button>
      <button type="button" aria-label={t('Reactions')} aria-expanded={picker} disabled={!s.permissions.reactions || !value.live} onClick={() => setPicker(!picker)}>☺ <span>{t('Reactions')}</span></button>
      {picker && <div className="room-chat-picker">{REACTIONS.map(reaction => <button key={reaction} aria-label={t(reaction)} onClick={() => { void channel.react(reaction); setPicker(false); }}>{REACTION_SYMBOLS[reaction]}</button>)}</div>}
      <label className="room-chat-quiet"><input type="checkbox" checked={value.quiet} onChange={e => quiet(e.target.checked)} />{t('Quiet mode')}</label>
    </div>
    <div className="room-chat-reactions" aria-live={value.quiet ? 'off' : 'polite'}>{value.reactions.map(r => <div key={r.id} className="room-chat-reaction"><span>{REACTION_SYMBOLS[r.reaction]}</span><small>{r.nickname}</small></div>)}</div>
    {value.open && <>
      {viewport.mobile && <div className="room-chat-backdrop" onClick={() => channel.setOpen(false)} />}
      <section ref={panel} id="room-chat-panel" className="room-chat-panel" role="dialog" aria-label={t('Chat')} aria-modal={viewport.mobile || undefined}
        style={{ '--chat-vh': `${viewport.height}px`, '--chat-vt': `${viewport.top}px` } as CSSProperties}
        onKeyDown={e => {
          e.stopPropagation();
          if (e.key === 'Escape') { e.preventDefault(); channel.setOpen(false); }
          if (e.key === 'Tab' && viewport.mobile) {
            const items = [...(panel.current?.querySelectorAll<HTMLElement>('button:not(:disabled), textarea:not(:disabled), input:not(:disabled), a[href]') ?? [])];
            const first = items[0], last = items.at(-1);
            if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus(); }
            else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
          }
        }}>
        <header><strong>{t('Chat')}</strong><button data-close type="button" onClick={() => channel.setOpen(false)}>{t('Close')}</button></header>
        <div className={`room-chat-game-status ${s.attention ? 'needs-attention' : ''}`} role="status"><span>{s.attention ? t('Your action needed') : t('Game continues')} {s.paused ? t('Paused') : countdown}</span><button type="button" onClick={() => channel.setOpen(false)}>{t('Return to game')}</button></div>
        {s.permissions.host && <details className="room-chat-host"><summary>{t('Room communication')}</summary>
          <label><input type="checkbox" checked={s.settings.text} disabled={busy} onChange={e => void channel.send({ type: 'settings', expectedRevision: s.settings.revision, text: e.target.checked, reactions: s.settings.reactions })} />{t('Text chat')}</label>
          <label><input type="checkbox" checked={s.settings.reactions} disabled={busy} onChange={e => void channel.send({ type: 'settings', expectedRevision: s.settings.revision, text: s.settings.text, reactions: e.target.checked })} />{t('Reactions')}</label>
          {clear ? <p>{t('Clear for everyone?')} <button disabled={busy} onClick={() => { void channel.send({ type: 'clear' }); setClear(false); }}>{t('Clear')}</button><button onClick={() => setClear(false)}>{t('Cancel')}</button></p> : <button disabled={busy} onClick={() => setClear(true)}>{t('Clear history')}</button>}
        </details>}
        <div ref={log} className="room-chat-log" role="log" aria-live={value.quiet ? 'off' : 'polite'} aria-relevant="additions" onScroll={() => { const el = log.current; if (el) { readingPosition.current = el.scrollTop; setAtBottom(el.scrollHeight - el.clientHeight - el.scrollTop < 40); } }}>
          {!messages.length && <p className="room-chat-empty">{t('No messages yet')}</p>}
          {messages.map(m => <article key={m.id}><div><strong>{m.nickname}</strong><time>{new Date(m.at).toLocaleTimeString(language, { hour: '2-digit', minute: '2-digit' })}</time></div><p>{m.logistics ? t(LOGISTICS_TEXT[m.logistics]) : m.text}</p></article>)}
        </div>
        {!atBottom && <button className="room-chat-new" onClick={() => { setAtBottom(true); if (log.current) log.current.scrollTop = log.current.scrollHeight; }}>{t('New messages')}</button>}
        {pending && <div className="room-chat-pending" role="status">
          {value.pending?.expired ? t('Retry window ended; delivery remains unconfirmed') : value.pending?.uncertain ? t('Delivery unconfirmed') : t('Sending…')}
          {pending.type === 'text' && <p>{pending.text}</p>}
          {value.pending?.uncertain && <button onClick={() => void channel.retry()}>{t('Retry same message')}</button>}
          {value.pending?.expired && <button onClick={() => { const text = channel.dismissExpired(); if (text) setDraft(current => current ? `${current}\n${text}` : text); }}>{t(pending.type === 'text' ? 'Keep text as draft' : 'Dismiss')}</button>}
        </div>}
        {value.error && <p className="room-chat-error" role="alert">{t(value.error)}</p>}
        {!value.live && <p className="room-chat-connection" role="status">{t('Reconnecting…')}</p>}
        {s.permissions.reason && <p className="room-chat-reason">{t(s.permissions.reason)}</p>}
        {s.permissions.logistics && <div className="room-chat-logistics">{LOGISTICS.map(code => <button key={code} disabled={busy} onClick={() => void channel.send({ type: 'logistics', logistics: code })}>{t(LOGISTICS_TEXT[code])}</button>)}</div>}
        <form onSubmit={e => { e.preventDefault(); void send(); }}><label htmlFor="room-chat-message">{t('Message')}</label><textarea ref={input} id="room-chat-message" rows={2} maxLength={600} value={draft} disabled={!s.permissions.text} onChange={e => setDraft(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(); } }} /><div><small>{Array.from(draft).length}/300</small><button type="submit" disabled={!s.permissions.text || busy || !draft.trim() || Array.from(draft).length > 300}>{t('Send')}</button></div></form>
      </section>
    </>}
  </div>;
}
