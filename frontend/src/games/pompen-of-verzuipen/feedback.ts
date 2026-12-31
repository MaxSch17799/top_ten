import { useEffect, useRef, useState } from 'react';
import type { PompenView } from '../../../../shared/pompenOfVerzuipen';

/** Optional sound and vibration. Decoration only: nothing here affects the game. */
const KEY = 'pompen-sound';
let audio: AudioContext | null = null;

const stored = () => { try { return localStorage.getItem(KEY) === 'on'; } catch { return false; } };
function unlock() {
  try { audio ??= new AudioContext(); void audio.resume(); } catch { /* no audio on this device */ }
}
function notes(pitches: number[], length = 0.14, type: OscillatorType = 'sine') {
  if (!audio || audio.state !== 'running') return;
  pitches.forEach((pitch, i) => {
    const at = audio!.currentTime + i * length, tone = audio!.createOscillator(), gain = audio!.createGain();
    tone.type = type; tone.frequency.value = pitch;
    gain.gain.setValueAtTime(0.12, at); gain.gain.exponentialRampToValueAtTime(0.001, at + length * 1.6);
    tone.connect(gain).connect(audio!.destination); tone.start(at); tone.stop(at + length * 1.7);
  });
}
/** Browsers reject vibration before the first tap, and iPhones do not support it. */
function buzz(pattern: number | number[]) {
  if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
  try { navigator.vibrate?.(pattern); } catch { /* unsupported */ }
}

export function useFeedback(s: PompenView | null) {
  const [sound, setSound] = useState(stored);
  const seen = useRef('');
  useEffect(() => {
    if (!sound) return;
    // A saved preference still needs one gesture after a reload before audio may start.
    unlock();
    window.addEventListener('pointerdown', unlock);
    return () => window.removeEventListener('pointerdown', unlock);
  }, [sound]);
  useEffect(() => {
    if (!s) return;
    const stamp = `${s.generation}:${s.round}:${s.turn}:${s.phase}`;
    const previous = seen.current;
    seen.current = stamp;
    if (!previous || previous === stamp) return;
    const me = s.yourPlayerId, turn = s.lastTurn;
    if (s.phase === 'PLAY') {
      if (s.yourHand.length) buzz(25);
    } else if (s.phase === 'REVEAL' && turn) {
      if (me && turn.drowned.includes(me)) { buzz([120, 60, 220]); if (sound) notes([330, 247, 165], 0.22, 'triangle'); }
      else if (me && turn.lost.includes(me)) { buzz([60, 40, 60]); if (sound) notes([440, 294], 0.16, 'triangle'); }
      else if (sound) notes([523, 659], 0.09);
    } else if (s.phase === 'COMPLETED' && s.winners.length) {
      if (me && s.winners.includes(me)) buzz([40, 40, 40, 40, 160]);
      if (sound) notes([523, 659, 784, 1047], 0.13);
    }
  }, [s, sound]);
  return {
    sound,
    toggle() {
      const next = !sound;
      try { localStorage.setItem(KEY, next ? 'on' : 'off'); } catch { /* preference lasts until reload */ }
      if (next) { unlock(); window.setTimeout(() => notes([659, 880], 0.08), 60); }
      setSound(next);
    },
  };
}
