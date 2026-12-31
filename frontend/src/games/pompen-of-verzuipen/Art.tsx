import type { CSSProperties } from 'react';
import { buoyHalves } from '../../../../shared/pompenOfVerzuipen';

/** Original artwork for this table. Card faces take public values only. */
/** Half a buoy is the left half of the ring over a faint outline, so it still reads at card size. */
export function Lifebuoy({ half = false, spent = false, size = 16 }: { half?: boolean; spent?: boolean; size?: number }) {
  const ring = half ? 'M16 5A11 11 0 0 0 16 27' : 'M16 5A11 11 0 0 0 16 27A11 11 0 0 0 16 5';
  return <svg className={`pv-buoy ${spent ? 'is-spent' : ''}`} width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
    {half && <circle cx="16" cy="16" r="11" fill="none" stroke="#10283a" strokeOpacity=".16" strokeWidth="8" />}
    <path d={ring} fill="none" stroke="var(--pv-ring, #fff8e7)" strokeWidth="8" />
    <path d={ring} fill="none" stroke="var(--pv-buoy, #e8492f)" strokeWidth="8" strokeDasharray="8.64 8.64" strokeDashoffset="4.32" />
    <circle cx="16" cy="16" r="15" fill="none" stroke="#10283a" strokeOpacity=".45" strokeWidth="1.5" />
    <circle cx="16" cy="16" r="7" fill="none" stroke="#10283a" strokeOpacity=".45" strokeWidth="1.5" />
  </svg>;
}

const CLOUD = 'M9 27h17a6 6 0 0 0 .6-12A9 9 0 0 0 9.300 13.600 6.800 6.800 0 0 0 9 27Z';

/** Calm to storm as the number climbs: 1-12 sun, then haze, cloud, rain and thunder. */
function Weather({ card }: { card: number }) {
  const band = Math.min(4, Math.floor((card - 1) / 12));
  return <svg className="pv-weather" viewBox="0 0 36 36" aria-hidden="true">
    {band < 2 && <g transform={band ? 'translate(-5 -5)' : undefined}>
      <circle cx="18" cy="18" r="7.500" fill="#f7b32b" />
      <path d="M18 3v5M18 28v5M3 18h5M28 18h5M7.400 7.400l3.500 3.500M25.100 25.100l3.500 3.500M28.600 7.400l-3.500 3.500M10.900 25.100l-3.500 3.500" stroke="#f7b32b" strokeWidth="2.600" strokeLinecap="round" />
    </g>}
    {band > 0 && <path d={CLOUD} transform={band === 1 ? 'translate(5 6) scale(.78)' : 'translate(0 -3)'} fill={['', '#fff', '#b9c9d6', '#7f9bb3', '#56688a'][band]} stroke="#10283a" strokeOpacity=".3" />}
    {band === 3 && <path d="M12 28l-2 5M19 28l-2 5M26 28l-2 5" stroke="#2f7fb5" strokeWidth="2.600" strokeLinecap="round" />}
    {band === 4 && <path d="M19 22l-5 8h4l-2 6 8-10h-4l3-4Z" fill="#ffd166" stroke="#10283a" strokeOpacity=".4" />}
  </svg>;
}

export function WeatherCard({ card }: { card: number }) {
  const halves = buoyHalves(card);
  return <span className="pv-card pv-weather-card" data-band={Math.min(4, Math.floor((card - 1) / 12))}>
    <span className="pv-card-buoys" aria-hidden="true">{halves ? <Lifebuoy half={halves === 1} size={15} /> : null}</span>
    <strong>{card}</strong>
    <Weather card={card} />
  </span>;
}

export function WaterCard({ level, max, label }: { level: number; max: number; label?: string }) {
  return <span className="pv-card pv-water-card" role="img" aria-label={label ?? `Water card ${level}`}>
    <span className="pv-water-fill" style={{ height: `${18 + (level / max) * 70}%` }} aria-hidden="true" />
    <strong aria-hidden="true">{level}</strong>
    <small aria-hidden="true">water</small>
  </span>;
}

/** A player's boat in a tank. Water climbs with the level; a drowned boat goes down. */
export function Tank({ level, max, drowned }: { level: number; max: number; drowned: boolean }) {
  const fill = drowned ? 100 : level ? 16 + (level / max) * 62 : 6;
  return <span className={`pv-tank ${drowned ? 'is-drowned' : ''}`} style={{ '--fill': `${fill}%` } as CSSProperties} aria-hidden="true">
    <span className="pv-tank-water" />
    <svg className="pv-boat" viewBox="0 0 48 34">
      <path d="M24 3v17" stroke="#fff8e7" strokeWidth="2.500" />
      <path d="M26 5l12 13H26Z" fill="#ffd166" />
      <path d="M22 8l-9 10h9Z" fill="#fff8e7" />
      <path d="M5 21h38l-6 10H11Z" fill="#c8603c" stroke="#10283a" strokeOpacity=".5" />
    </svg>
    <b>{drowned ? '✕' : level || ''}</b>
  </span>;
}
