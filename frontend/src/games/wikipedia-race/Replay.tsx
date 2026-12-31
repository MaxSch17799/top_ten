import { useEffect, useState } from 'react';
import { wikiTime, type WikiRound } from '../../../../shared/wikipediaRace';
const colors = ['#5367d9', '#ce6941', '#21856e', '#a64d8a', '#94732d', '#637d9e', '#9d4f45', '#56773a', '#7253aa', '#267d95', '#aa655c', '#747435'];

export default function Replay({ round }: { round: WikiRound }) {
  const [selected, setSelected] = useState(round.results.map(r => r.playerId));
  const [at, setAt] = useState(0), [playing, setPlaying] = useState(false), [speed, setSpeed] = useState(4);
  const done = at >= Math.max(1, round.durationMs);
  const duration = Math.max(1, round.durationMs), visible = round.results.filter(r => selected.includes(r.playerId));
  const maxSteps = Math.max(2, ...visible.map(r => r.route.length)), width = Math.max(660, maxSteps * 185 + 50);
  const shared = new Map<number, Set<string>>();
  for (const r of visible) for (const visit of r.route) { const ids = shared.get(visit.pageId) ?? new Set(); ids.add(r.playerId); shared.set(visit.pageId, ids); }
  useEffect(() => {
    if (!playing || done) return;
    let previous = performance.now();
    const timer = window.setInterval(() => { const now = performance.now(); const delta = now - previous; previous = now; setAt(t => Math.min(duration, t + delta * speed)); }, 40);
    return () => clearInterval(timer);
  }, [playing, speed, duration, done]);
  return <section className="wiki-replay wiki-panel" aria-label="Animated route replay">
    <div className="wiki-section-title"><span className="wiki-kicker">Every detour tells a story</span><h2>The paths you took</h2><p>Compare routes together. Shared articles are marked with a meeting dot. Scroll sideways to follow longer journeys.</p></div>
    <div className="wiki-replay-players">{round.results.map((r, i) => <button key={r.playerId} aria-pressed={selected.includes(r.playerId)} style={{ borderColor: colors[i % colors.length], color: colors[i % colors.length] }} onClick={() => setSelected(old => old.includes(r.playerId) ? old.filter(id => id !== r.playerId) : [...old, r.playerId])}>{r.nickname}</button>)}</div>
    <div className="wiki-playback"><button className="primary" onClick={() => { if (done) setAt(0); setPlaying(done || !playing); }}>{playing && !done ? 'Ⅱ Pause' : '▶ Play'}</button><button className="secondary" onClick={() => { setAt(0); setPlaying(false); }}>↺ Restart</button><label>Speed<select aria-label="Replay speed" value={speed} onChange={e => setSpeed(Number(e.target.value))}>{[1, 2, 4, 8, 16].map(n => <option value={n} key={n}>{n}×</option>)}</select></label><output>{wikiTime(at)} / {wikiTime(duration)}</output></div>
    <input className="wiki-scrubber" aria-label="Replay position" type="range" min={0} max={duration} step={100} value={at} onChange={e => setAt(Number(e.target.value))} />
    {!visible.length && <p>Select a player to explore their route.</p>}
    <div className="wiki-replay-scroll" tabIndex={0} aria-label="Scrollable route diagram">
      <svg width={width} height={Math.max(100, visible.length * 150 + 20)} role="img" aria-label="Player routes with article titles and time spent">
        {visible.map((r, row) => {
          const color = colors[round.results.indexOf(r) % colors.length], y = row * 150 + 68;
          let active = 0; for (let j = 0; j < r.route.length; j++) if (r.route[j].enteredMs <= at) active = j;
          const visit = r.route[active], next = r.route[active + 1];
          const fraction = next ? Math.min(1, Math.max(0, (at - visit.enteredMs) / Math.max(1, next.enteredMs - visit.enteredMs))) : 0;
          return <g key={r.playerId}>
            <text x={30} y={y - 40} fill={color} className="wiki-svg-player">{r.nickname} · {r.clicks} clicks{r.finishedMs !== null && at >= r.finishedMs ? ' · Finished ⚑' : ''}</text>
            <line x1={42} x2={42 + (r.route.length - 1) * 185} y1={y} y2={y} stroke={color} strokeWidth={2} opacity={0.22} />
            {r.route.map((v, i) => {
              const x = 42 + i * 185, reached = at >= v.enteredMs, target = v.pageId === round.target.pageId;
              return <g key={`${i}-${v.pageId}`} opacity={reached ? 1 : 0.35}><title>{v.title} · arrived {wikiTime(v.enteredMs)} · stayed {((v.leftMs ?? round.durationMs) - v.enteredMs) / 1000}s</title>
                {i > 0 && reached && <line x1={x - 185} x2={x} y1={y} y2={y} stroke={color} strokeWidth={3} />}
                <circle cx={x} cy={y} r={target ? 13 : 9} fill={target ? '#fff1ba' : '#fff'} stroke={color} strokeWidth={2} />
                {(shared.get(v.pageId)?.size ?? 0) > 1 && <circle cx={x + 10} cy={y - 12} r={4} fill={color} />}
                <text x={x - 12} y={y + 30} fill="#272b35" className="wiki-svg-title">{v.title.length > 23 ? `${v.title.slice(0, 21)}…` : v.title}</text>
                <text x={x - 12} y={y + 49} fill="#707688" className="wiki-svg-time">{wikiTime(v.enteredMs)} · {Math.max(0, Math.round(((v.leftMs ?? round.durationMs) - v.enteredMs) / 1000))}s here</text>
              </g>;
            })}
            <circle cx={42 + (active + fraction) * 185} cy={y} r={5} fill={color} stroke="white" strokeWidth={1.5} />
          </g>;
        })}
      </svg>
    </div>
    <details className="wiki-rules"><summary>Read the complete routes</summary>{visible.map(r => <div key={r.playerId}><h3>{r.nickname}{r.finishedMs === null ? ' · unfinished' : ' · finished'}</h3><ol>{r.route.map((v, i) => <li key={i}>{v.title} <small>· {wikiTime(v.enteredMs)} · {Math.max(0, Math.round(((v.leftMs ?? round.durationMs) - v.enteredMs) / 1000))}s here</small></li>)}</ol></div>)}</details>
  </section>;
}
