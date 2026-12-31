import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { adminReauthorize, ApiError, createGame } from '../api';
import { loadOverrideToken, saveOverrideToken } from '../lib/adminSession';
import { saveSession } from '../lib/session';
import { DEFAULT_SEA_SETTINGS, SEA_DECK } from '../../../shared/seaSaltPaper';
import Card from '../games/sea-salt-paper/Card';
import Rules from '../games/sea-salt-paper/Rules';
import { useSeaLanguage } from '../games/sea-salt-paper/i18n';
import PasswordPromptDialog from './PasswordPromptDialog';
import '../seaSaltPaper.css';

export default function SeaSaltPaperHome() {
  const navigate = useNavigate(),
    { language, setLanguage, t } = useSeaLanguage();
  const [nickname, setNickname] = useState(''),
    [code, setCode] = useState(''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [override, setOverride] = useState(false),
    [password, setPassword] = useState('');
  const create = async (token?: string | null) => {
    const r = await createGame({
      gameType: 'sea-salt-paper',
      hostNickname: nickname.trim(),
      settings: DEFAULT_SEA_SETTINGS,
      overrideToken: token ?? undefined,
    });
    saveSession({
      gameId: r.gameId,
      playerId: r.playerId,
      playerToken: r.playerToken,
      hostToken: r.hostToken,
      role: 'HOST',
    });
    navigate(`/g/${r.gameId}`);
  };
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await create(loadOverrideToken());
    } catch (e) {
      if (e instanceof ApiError && e.code === 'LIMIT_NEAR') setOverride(true);
      else setError(e instanceof Error ? e.message : t('Connection failed'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <main className="sea sea-home">
      <nav className="sea-topnav">
        <Link to="/">← {t('All games')}</Link>
        <select
          aria-label="Language / Sprache"
          value={language}
          onChange={(e) => setLanguage(e.target.value as 'en' | 'de')}
        >
          <option value="en">English</option>
          <option value="de">Deutsch</option>
        </select>
      </nav>
      <section className="sea-home-hero">
        <div className="sea-home-copy">
          <p className="sea-eyebrow">{t('A little paper. A whole ocean.')}</p>
          <h1>
            Sea Salt
            <br />
            <em>& Paper</em>
            <span className="sea-title-wave">≈</span>
          </h1>
          <h2>{t('Collect a little. Risk a little.')}</h2>
          <p>
            {t(
              'Build your hand, unfold clever combinations, and choose the perfect moment to end the round.',
            )}
          </p>
          <form className="sea-create" onSubmit={submit}>
            <label>
              {t('Your nickname')}
              <input
                autoComplete="nickname"
                required
                maxLength={20}
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
              />
            </label>
            <button className="sea-primary" disabled={busy}>
              {busy ? t('Creating…') : t('Create lobby')} <span>↗</span>
            </button>
          </form>
          <p className="sea-small">
            {t('2–4 friends · 30 minutes · One phone each')}
          </p>
          {error && (
            <p className="sea-error" role="alert">
              {t(error)}
            </p>
          )}
        </div>
        <div className="sea-home-art" aria-hidden="true">
          <div className="sea-orbit" />
          <Card
            card={SEA_DECK.find((c) => c.type === 'shell')}
            language={language}
          />
          <Card
            card={SEA_DECK.find(
              (c) => c.type === 'boat' && c.colour === 'yellow',
            )}
            language={language}
          />
          <Card
            card={SEA_DECK.find(
              (c) => c.type === 'crab' && c.colour === 'green',
            )}
            language={language}
          />
          <span className="sea-art-caption">
            {t('58 cards. Endless little possibilities.')}
          </span>
        </div>
      </section>
      <form
        className="sea-code-form"
        onSubmit={(e) => {
          e.preventDefault();
          navigate(`/g/${code}`);
        }}
      >
        <label>
          {t('Room code')}
          <input
            inputMode="numeric"
            pattern="[0-9]{4}"
            maxLength={4}
            required
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
            placeholder="0000"
          />
        </label>
        <button>{t('Join lobby')} →</button>
      </form>
      <Rules language={language} />
      <footer className="sea-footer">
        {t('By Bruno Cathala & Théo Rivière · Published by Bombyx')}
        <br />
        {t(
          'Original folded-paper artwork. Private, noncommercial fan adaptation.',
        )}
      </footer>
      {override && (
        <PasswordPromptDialog
          title="Usage limit override"
          message="Enter the admin password to create a lobby near the configured usage limit."
          password={password}
          loading={busy}
          error={error || null}
          onPasswordChange={setPassword}
          onClose={() => setOverride(false)}
          onSubmit={async () => {
            setBusy(true);
            try {
              const r = await adminReauthorize(password);
              saveOverrideToken(r.token);
              await create(r.token);
              setOverride(false);
            } catch (e) {
              setError(e instanceof Error ? e.message : t('Connection failed'));
            } finally {
              setBusy(false);
            }
          }}
        />
      )}
    </main>
  );
}
