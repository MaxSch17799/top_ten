import { gameComponents } from '../app/games';
import { isGameType } from '../../../shared/games';
import { Suspense, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ApiError, BACKEND_BASE, request } from '../api';
import LobbyCodeForm from './LobbyCodeForm';
import RoomCommunications from '../communication/RoomCommunications';
import { forgetSessionForGame } from '../lib/session';
import { useInterfaceLanguage } from '../hooks/useInterfaceLanguage';

export default function GameRoute({ display = false }: { display?: boolean }) {
  const { gameId = '' } = useParams();
  const [info, setInfo] = useState<{ gameId: string; gameType: string; communication?: boolean } | null>(
    null,
  );
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [sessionAttempt, setSessionAttempt] = useState(0);
  const { language } = useInterfaceLanguage();
  useEffect(() => {
    const retry = () => {
      setError(null);
      setAttempt((n) => n + 1);
    };
    window.addEventListener('online', retry);
    return () => window.removeEventListener('online', retry);
  }, []);
  useEffect(() => {
    let cancelled = false;
    request<{ gameType: string; communication?: boolean }>(
      `${BACKEND_BASE}/api/game/${encodeURIComponent(gameId)}/info`,
    )
      .then((data) => {
        if (!cancelled) setInfo({ gameId, gameType: data.gameType, communication: data.communication });
      })
      .catch((failure: unknown) => {
        if (!cancelled)
          setError(
            failure instanceof ApiError && failure.status === 404
              ? (language === 'de' ? 'Lobby nicht gefunden. Prüfe die Nummer.' : 'Lobby not found. Check the number.')
              : (language === 'de' ? 'Verbindung nicht verfügbar. Bitte erneut versuchen.' : 'Connection unavailable. Please try again.'),
          );
      });
    return () => {
      cancelled = true;
    };
  }, [gameId, attempt, language]);
  if (info?.gameId !== gameId)
    return (
      <main className="page sheet">
        <section className="host-form">
          <p role="status">{error ?? 'Finding your game…'}</p>
          {error && (
            <button
              className="secondary"
              onClick={() => {
                setError(null);
                setAttempt((n) => n + 1);
              }}
            >
              Retry connection
            </button>
          )}
          <Link to="/">All games</Link>
          {error && <LobbyCodeForm initialCode={gameId} />}
        </section>
      </main>
    );
  const game = gameComponents[isGameType(info.gameType) ? info.gameType : 'top10'];
  if (display && isGameType(info.gameType) && !game.hasDisplay)
    return (
      <main className="page sheet">
        <section className="host-form stack" style={{ fontFamily: 'var(--font-body)' }}>
          <p className="eyebrow">{game.title}</p>
          <h1>TV display unavailable</h1>
          <p>This game does not have a dedicated TV display. Play in the regular room on each player’s device.</p>
          <Link to={`/g/${encodeURIComponent(gameId)}`}>Open game room</Link>
          <Link to="/">All games</Link>
        </section>
      </main>
    );
  const Room = game.Room;
  const content = <Room key={`${gameId}-${display}-${sessionAttempt}`} gameId={gameId} display={display} />;
  return <Suspense fallback={<main className="page">{game.loading}</main>}>
    {info.communication && !display && info.gameType !== 'wavelength'
      ? <RoomCommunications key={`${gameId}-${sessionAttempt}`} roomId={gameId} onForget={() => { forgetSessionForGame(gameId); setSessionAttempt(n => n + 1); }}>{content}</RoomCommunications>
      : content}
  </Suspense>;
}
