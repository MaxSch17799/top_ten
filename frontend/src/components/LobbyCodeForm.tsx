import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useInterfaceLanguage } from '../hooks/useInterfaceLanguage';

export default function LobbyCodeForm({ initialCode = '' }: { initialCode?: string }) {
  const [code, setCode] = useState(initialCode), [invalid, setInvalid] = useState(false);
  const navigate = useNavigate(), { language } = useInterfaceLanguage(), german = language === 'de';
  const submit = (event: FormEvent) => {
    event.preventDefault(); const value = code.trim();
    if (!/^[0-9]{4}$/.test(value)) { setInvalid(true); return; }
    navigate(`/g/${value}`);
  };
  return <form className="platform-join" onSubmit={submit} noValidate>
    <div><label htmlFor="platform-lobby-code">{german ? 'Lobby-Nummer' : 'Lobby number'}</label>
      <input id="platform-lobby-code" type="text" inputMode="numeric" autoComplete="off" pattern="[0-9]{4}" placeholder="1234" value={code} aria-invalid={invalid || undefined} aria-describedby="platform-lobby-help" onChange={e => { setCode(e.target.value); setInvalid(false); }} />
      <button type="submit">{german ? 'Lobby beitreten' : 'Join lobby'}</button></div>
    <p id="platform-lobby-help" role={invalid ? 'alert' : undefined}>{invalid ? (german ? 'Bitte genau vier Ziffern eingeben.' : 'Enter exactly four digits.') : (german ? 'Schon eingeladen? Gib die vierstellige Nummer ein.' : 'Already invited? Enter the four-digit number.')}</p>
  </form>;
}
