import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  SEA_COLOURS,
  SEA_TYPES,
  type SeaAction,
  type SeaCard,
  type SeaView,
} from '../../../shared/seaSaltPaper';
import { joinGame } from '../api';
import {
  loadSessionForGame,
  saveSession,
  forgetSessionForGame,
} from '../lib/session';
import type { SessionData } from '../lib/types';
import { useGameConnection } from '../hooks/useGameConnection';
import { useRoomCommand } from '../hooks/useRoomCommand';
import Card, { SeaArt } from '../games/sea-salt-paper/Card';
import Dialog from '../games/sea-salt-paper/Dialog';
import Rules from '../games/sea-salt-paper/Rules';
import Settings from '../games/sea-salt-paper/Settings';
import Results from '../games/sea-salt-paper/Results';
import {
  SEA_DESCRIPTIONS,
  useSeaLanguage,
  type SeaLanguage,
} from '../games/sea-salt-paper/i18n';
import AddPlayerPanel from './AddPlayerPanel';
import '../seaSaltPaper.css';
import Hand from '../games/sea-salt-paper/Hand';
import {
  Timer,
  PublicTable,
  Piles,
  Decision,
} from '../games/sea-salt-paper/Table';
import { name, type Act } from '../games/sea-salt-paper/types';

const EVENT_TEXT: Record<string, string> = {
  round: 'Started a round',
  'restart-round': 'Restarted the round',
  draw: 'Drew privately',
  discard: 'Discarded a card',
  take: 'Took a discard',
  retrieve: 'Retrieved a card privately',
  'duo-crab': 'Played a crab duo',
  'duo-boat': 'Played a boat duo',
  'duo-fish': 'Played a fish duo',
  'duo-steal': 'Played shark + swimmer',
  boat: 'Extra turn!',
  steal: 'Stole a random card',
  reveal: 'Revealed a protected hand',
  'last-chance': 'LAST CHANCE',
  stop: 'STOP',
  'bet-won': 'Bet won',
  'bet-lost': 'Bet lost',
  exhausted: 'Deck exhausted · no points',
  mermaids: 'Four mermaids · instant victory',
  'no-target': 'No eligible target',
  timer: 'Timer expired. No choice was made for you.',
  end: 'Ended the game',
  lobby: 'Returned to lobby',
};

export default function SeaSaltPaperGame({
  gameId,
  display = false,
}: {
  gameId: string;
  display?: boolean;
}) {
  const { language, setLanguage, t } = useSeaLanguage(),
    [session, setSession] = useState<SessionData | null>(() =>
      display ? null : loadSessionForGame(gameId),
    );
  const token = display
    ? (new URLSearchParams(location.hash.slice(1)).get('token') ?? undefined)
    : session?.playerToken;
  const {
    state: s,
    wsStatus,
    lastError,
    requestState,
    receivedAt,
  } = useGameConnection<SeaView>({ gameId, playerToken: token });
  const [nickname, setNickname] = useState(''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [invite, setInvite] = useState(false),
    [inspect, setInspect] = useState<SeaCard | null>(null),
    [confirm, setConfirm] = useState<string | null>(null);
  const [motion, setMotion] = useState(
      () => localStorage.getItem('sea-motion') !== 'off',
    ),
    [assistance, setAssistance] = useState(
      () => localStorage.getItem('sea-assistance') !== 'off',
    ),
    [sound, setSound] = useState(false);
  const audio = useRef<AudioContext | null>(null),
    lastEvent = s?.events.at(-1)?.id;
  useEffect(() => {
    if (!sound || !audio.current || !lastEvent) return;
    const ctx = audio.current;
    if (ctx.state !== 'running') return;
    const oscillator = ctx.createOscillator(),
      gain = ctx.createGain();
    oscillator.connect(gain);
    gain.connect(ctx.destination);
    oscillator.frequency.value = 520;
    gain.gain.setValueAtTime(0.035, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.13);
    oscillator.start();
    oscillator.stop(ctx.currentTime + 0.14);
  }, [lastEvent, sound]);
  useEffect(
    () => () => {
      void audio.current?.close();
    },
    [],
  );
  const { send, retry } = useRoomCommand<SeaAction>({
    gameId,
    token: display ? undefined : session?.playerToken,
    refresh: requestState,
    setBusy,
    setError,
  });
  const act: Act = async (type, payload = {}) =>
    s
      ? send({
          id: crypto.randomUUID(),
          type,
          payload,
          generation: s.generation,
          revision: s.revision,
          round: s.round,
        })
      : false;
  const join = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const r = await joinGame(gameId, nickname.trim());
      const next: SessionData = {
        gameId,
        playerId: r.playerId,
        playerToken: r.playerToken,
        role: 'PLAYER',
      };
      saveSession(next);
      setSession(next);
    } catch (e) {
      setError(e instanceof Error ? e.message : t('Connection failed'));
    } finally {
      setBusy(false);
    }
  };
  if (!session && !display)
    return (
      <main className="sea sea-join">
        <Link to="/">← {t('All games')}</Link>
        <SeaArt type="back" />
        <p className="sea-eyebrow">
          {t('Room code')} {gameId}
        </p>
        <h1>
          Sea Salt <em>& Paper</em>
        </h1>
        <form onSubmit={join}>
          <label>
            {t('Your nickname')}
            <input
              required
              autoComplete="nickname"
              maxLength={20}
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
            />
          </label>
          <button className="sea-primary" disabled={busy}>
            {t('Join lobby')}
          </button>
        </form>
        {error && (
          <p className="sea-error" role="alert">
            {t(error)}
          </p>
        )}
      </main>
    );
  if (!s)
    return (
      <main className="sea sea-join">
        <p role="status">
          {lastError ??
            t(
              display && !token
                ? 'Use the host’s public-display link.'
                : 'Reconnecting… Your table is saved.',
            )}
        </p>
        <button onClick={() => void requestState()}>
          {t('Retry connection')}
        </button>
        {lastError && !display && (
          <button
            onClick={() => {
              forgetSessionForGame(gameId);
              setSession(null);
            }}
          >
            {t('Join lobby')}
          </button>
        )}
        <Link to="/">{t('All games')}</Link>
      </main>
    );
  const host = !display && s.yourRole === 'HOST',
    finished = s.phase === 'RESULTS' || s.phase === 'COMPLETED',
    latest = s.events.at(-1);
  const confirmText =
    confirm === 'stop'
      ? 'STOP ends the round now. Everyone earns their card points.'
      : confirm === 'last-chance'
        ? 'LAST CHANCE reveals and protects your hand. Each opponent gets a final turn. Ties favour you.'
        : confirm === 'restart-round'
          ? 'Restarting discards this unfinished round. Earlier scores are preserved.'
          : confirm === 'lobby'
            ? 'Return to the lobby and reset this match?'
            : 'End this match?';
  return (
    <main
      className={`sea sea-game ${display ? 'sea-display' : ''} ${finished ? 'sea-finished' : ''} ${!motion ? 'sea-no-motion' : ''}`}
    >
      <header className="sea-header">
        <Link className="sea-brand" to="/sea-salt-paper">
          Sea Salt <em>& Paper</em>
        </Link>
        <span className="sea-room-label">
          {t('Room code')} <strong>{gameId}</strong>
          {s.round > 0 && (
            <>
              {' '}
              · {t('Round')} {s.round} · {t('Target')} {s.target}
            </>
          )}
        </span>
        <Timer s={s} receivedAt={receivedAt} />
        <select
          aria-label="Language / Sprache"
          value={language}
          onChange={(e) => setLanguage(e.target.value as SeaLanguage)}
        >
          <option value="en">EN</option>
          <option value="de">DE</option>
        </select>
        <Link to="/">{t('All games')}</Link>
      </header>
      {wsStatus !== 'open' && (
        <p className="sea-notice" role="status">
          {lastError ?? t('Reconnecting… Your table is saved.')}
        </p>
      )}
      {error && (
        <div className="sea-error" role="alert">
          {t(error)}{' '}
          {retry && (
            <button onClick={() => void send(retry)}>
              {t('Retry same action safely')}
            </button>
          )}
        </div>
      )}
      {s.phase === 'LOBBY' ? (
        <section className="sea-lobby">
          <div>
            <p className="sea-eyebrow">{t('A little paper. A whole ocean.')}</p>
            <h1>{t('Your table is taking shape.')}</h1>
            <p>
              {t('Invite your friends. Everyone starts with an empty hand.')}
            </p>
            <div className="sea-lobby-players" aria-label={t('Players')}>
              {s.players.map((p, i) => (
                <article key={p.playerId}>
                  <span className="sea-seat-number">0{i + 1}</span>
                  <span>
                    <strong>{p.nickname}</strong>
                    <small>
                      {t(
                        p.role === 'HOST'
                          ? 'Host'
                          : p.connected
                            ? 'Ready'
                            : 'Offline',
                      )}
                    </small>
                  </span>
                  {host && (
                    <div>
                      <button
                        aria-label={`${t('Move up')} ${p.nickname}`}
                        disabled={busy || i === 0}
                        onClick={() => {
                          const ids = s.players.map((p) => p.playerId);
                          [ids[i - 1], ids[i]] = [ids[i], ids[i - 1]];
                          void act('reorder', { order: ids });
                        }}
                      >
                        ↑
                      </button>
                      {p.role !== 'HOST' && (
                        <button
                          aria-label={`${t('Remove')} ${p.nickname}`}
                          disabled={busy}
                          onClick={() =>
                            void act('remove', { playerId: p.playerId })
                          }
                        >
                          ×
                        </button>
                      )}
                    </div>
                  )}
                </article>
              ))}
            </div>
            <div className="sea-buttons">
              {!display && (
                <button onClick={() => setInvite(true)}>
                  {t('Invite players / QR')}
                </button>
              )}
              {host && (
                <>
                  <button disabled={busy} onClick={() => void act('randomize')}>
                    {t('Randomize seats')}
                  </button>
                  <button
                    className="sea-primary"
                    disabled={busy || s.players.length < 2}
                    onClick={() => void act('start')}
                  >
                    {t('Start game')} ↗
                  </button>
                </>
              )}
            </div>
            {!host && <p>{t('Waiting for the host…')}</p>}
          </div>
          {host && (
            <Settings
              key={JSON.stringify(s.settings)}
              s={s}
              language={language}
              busy={busy}
              apply={(settings) => act('settings', { settings })}
            />
          )}
        </section>
      ) : (
        <>
          <div
            className={`sea-status ${s.lastChance ? 'sea-status-final' : ''}`}
          >
            <span>◈</span>
            <strong>
              {s.paused
                ? t('Game paused')
                : finished
                  ? t(s.winners.length ? 'Victory' : 'Round results')
                  : s.turn === s.yourPlayerId
                    ? t('Your turn')
                    : `${name(s, s.turn)} · ${t('Taking a turn')}`}
            </strong>
            {s.paused && !display && (host || s.yourPlayerId === s.turn) && (
              <button disabled={busy} onClick={() => void act('resume')}>
                {t('Resume')}
              </button>
            )}
          </div>
          {s.lastChance && (
            <section className="sea-last-banner">
              <strong>
                ⚑ {name(s, s.lastChance.caller)}{' '}
                {t('declared LAST CHANCE with')} {s.lastChance.score}{' '}
                {t('card points.')}
              </strong>
              <div>
                {s.players.map((p) => (
                  <span key={p.playerId}>
                    {p.nickname}:{' '}
                    {t(
                      p.protected
                        ? 'Hand revealed & protected'
                        : 'Final turn remaining',
                    )}
                  </span>
                ))}
              </div>
            </section>
          )}
          <div className="sea-live-event" aria-live="polite" aria-atomic="true">
            <span key={latest?.id}>
              {latest
                ? `${name(s, latest.actor)} · ${t(EVENT_TEXT[latest.type] ?? latest.type)}${latest.target ? ` → ${name(s, latest.target)}` : ''}`
                : '≈'}
            </span>
          </div>
          {s.privateNotice && s.privateNotice.event === latest?.id && (
            <p className="sea-private-notice" role="status">
              {t(
                s.privateNotice.kind === 'received'
                  ? 'You received'
                  : 'You lost',
              )}
              : {SEA_TYPES[s.privateNotice.card.type][language]} ·{' '}
              {SEA_COLOURS[s.privateNotice.card.colour][language]}
            </p>
          )}
          {finished && <Results s={s} language={language} />}
          <PublicTable s={s} language={language} inspect={setInspect} />
          {!finished && (
            <div className="sea-center">
              <Piles
                s={s}
                language={language}
                busy={busy || display}
                act={act}
                inspect={setInspect}
              />
              <Decision
                s={s}
                language={language}
                busy={busy || display}
                act={act}
              />
            </div>
          )}
          {!display && (
            <Hand
              key={`${s.generation}-${s.round}`}
              s={s}
              language={language}
              busy={busy}
              assistance={assistance}
              act={act}
              inspect={setInspect}
              declare={setConfirm}
            />
          )}
          {host && s.phase === 'RESULTS' && (
            <button
              className="sea-primary sea-next"
              disabled={busy}
              onClick={() => void act('next-round')}
            >
              {t('Next round')} →
            </button>
          )}
          {host && s.phase === 'COMPLETED' && (
            <div className="sea-buttons sea-next">
              <button
                className="sea-primary"
                disabled={busy}
                onClick={() => void act('lobby')}
              >
                {t('Play again')}
              </button>
              <button disabled={busy} onClick={() => void act('lobby')}>
                {t('Return to lobby')}
              </button>
            </div>
          )}
        </>
      )}
      <div className="sea-table-footer">
        <div className="sea-preferences">
          <label>
            <input
              type="checkbox"
              checked={motion}
              onChange={(e) => {
                setMotion(e.target.checked);
                localStorage.setItem(
                  'sea-motion',
                  e.target.checked ? 'on' : 'off',
                );
              }}
            />
            {t('Motion')}
          </label>
          <label>
            <input
              type="checkbox"
              checked={assistance}
              onChange={(e) => {
                setAssistance(e.target.checked);
                localStorage.setItem(
                  'sea-assistance',
                  e.target.checked ? 'on' : 'off',
                );
              }}
            />
            {t('Assistance')}
          </label>
          <label>
            <input
              type="checkbox"
              checked={sound}
              onChange={(e) => {
                if (e.target.checked) {
                  audio.current ??= new AudioContext();
                  void audio.current.resume();
                }
                setSound(e.target.checked);
              }}
            />
            {t('Sound')}
          </label>
        </div>
        {host && (
          <details className="sea-host-controls">
            <summary>{t('Host controls')}</summary>
            <div className="sea-buttons">
              {s.displayUrl && (
                <a href={s.displayUrl} target="_blank" rel="noreferrer">
                  {t('Open public display')} ↗
                </a>
              )}
              {s.phase === 'PLAY' && (
                <>
                  <button
                    disabled={busy}
                    onClick={() => void act(s.paused ? 'resume' : 'pause')}
                  >
                    {t(s.paused ? 'Resume' : 'Pause')}
                  </button>
                  {s.settings.turnSeconds > 0 && (
                    <button
                      disabled={busy}
                      onClick={() => void act('add-time')}
                    >
                      {t('Add 30 seconds')}
                    </button>
                  )}
                  <button
                    disabled={busy}
                    onClick={() => setConfirm('restart-round')}
                  >
                    {t('Restart this round')}
                  </button>
                </>
              )}
              {s.phase !== 'LOBBY' && (
                <button disabled={busy} onClick={() => setConfirm('lobby')}>
                  {t('Return to lobby')}
                </button>
              )}
              {s.phase !== 'COMPLETED' && (
                <button disabled={busy} onClick={() => setConfirm('end')}>
                  {t('End game')}
                </button>
              )}
            </div>
          </details>
        )}
        {display && (
          <button
            onClick={() => {
              if (document.fullscreenElement) void document.exitFullscreen();
              else
                void document.documentElement
                  .requestFullscreen()
                  .catch(() => undefined);
            }}
          >
            {t('Fullscreen')}
          </button>
        )}
      </div>
      <Rules language={language} />
      {invite && (
        <AddPlayerPanel
          gameCode={gameId}
          joinUrl={`${location.origin}/g/${gameId}`}
          onClose={() => setInvite(false)}
          translate={t}
        />
      )}
      {inspect && (
        <Dialog
          title={SEA_TYPES[inspect.type][language]}
          close={() => setInspect(null)}
          closeLabel={t('Close')}
        >
          <div className="sea-card-detail">
            <Card card={inspect} language={language} />
            <div>
              <p className="sea-eyebrow">
                {t(
                  {
                    duo: 'Duo',
                    collector: 'Collector',
                    multiplier: 'Multiplier',
                    special: 'Special',
                  }[SEA_TYPES[inspect.type].category],
                )}{' '}
                · {SEA_COLOURS[inspect.colour][language]} (
                {SEA_COLOURS[inspect.colour].code})
              </p>
              <p>{SEA_DESCRIPTIONS[inspect.type][language === 'de' ? 1 : 0]}</p>
              <p className="sea-small">×{SEA_TYPES[inspect.type].count} / 58</p>
            </div>
          </div>
        </Dialog>
      )}
      {confirm && (
        <Dialog
          title={t(
            confirm === 'stop'
              ? 'Confirm STOP'
              : confirm === 'last-chance'
                ? 'Confirm LAST CHANCE'
                : 'Host controls',
          )}
          close={() => setConfirm(null)}
          closeLabel={t('Close')}
        >
          <p>{t(confirmText)}</p>
          <div className="sea-buttons">
            <button onClick={() => setConfirm(null)}>{t('Cancel')}</button>
            <button
              className="sea-primary"
              disabled={busy}
              onClick={async () => {
                if (await act(confirm)) setConfirm(null);
              }}
            >
              {t('Confirm')}
            </button>
          </div>
        </Dialog>
      )}
    </main>
  );
}
