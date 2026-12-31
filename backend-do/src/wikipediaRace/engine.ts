import { checkedWikiSettings, WIKI_CHALLENGES, type WikiAction, type WikiArticle, type WikiPage, type WikiResult, type WikiRound, type WikiSettings, type WikiView, type WikiVisit } from '../../../shared/wikipediaRace.js';
import { getArticle, pageRef, titleKey, WikiError } from './articles.js';

export interface StoredPlayer { playerId: string; nickname: string; role: 'HOST' | 'PLAYER'; token: string; connected: boolean }
interface Run { route: WikiVisit[]; trail?: WikiPage[]; finishedMs: number | null; stopped: boolean; requestIds: string[] }
export interface WikiState {
  gameId: string; version: number; revision: number; generation: number; phase: WikiView['phase'];
  settings: WikiSettings; players: Record<string, StoredPlayer>; order: string[]; round: number;
  start: WikiPage | null; target: WikiPage | null; runs: Record<string, Run>; results: WikiRound[];
  startAt: number | null; deadline: number | null; pausedAt: number | null; pausedMs: number;
  expiresAt: number; message: string; requests: Record<string, string[]>; usedChallenges: string[];
}
export type ArticleProvider = typeof getArticle;
const TTL = 4 * 3600_000;
const familiar: Record<'en' | 'de', readonly string[]> = {
  en: ['Earth', 'Moon', 'Sun', 'Solar System', 'Apollo 11', 'Astronomy', 'Physics', 'Albert Einstein', 'Science', 'Human', 'Ocean', 'Water', 'Europe', 'Germany', 'United States', 'Japan', 'Mexico', 'Chocolate', 'Animal', 'Music', 'Football', 'Computer', 'Internet', 'Planet', 'Mars', 'Africa', 'France', 'Berlin', 'London', 'Tree', 'Oxygen', 'Carbon', 'Energy', 'Mathematics', 'Light', 'Space', 'Asia', 'Pacific Ocean', 'Atlantic Ocean', 'Life', 'History', 'Art', 'Technology', 'Chemistry', 'Biology', 'Nature', 'Food', 'Climate', 'China', 'India', 'Australia', 'Canada', 'Italy', 'Spain', 'Brazil', 'Language', 'Sport', 'Volcano'],
  de: ['Erde', 'Mond', 'Sonne', 'Sonnensystem', 'Apollo 11', 'Astronomie', 'Physik', 'Albert Einstein', 'Wissenschaft', 'Mensch', 'Ozean', 'Wasser', 'Europa', 'Deutschland', 'Vereinigte Staaten', 'Japan', 'Mexiko', 'Schokolade', 'Tier', 'Musik', 'Fußball', 'Computer', 'Internet', 'Planet', 'Mars (Planet)', 'Afrika', 'Frankreich', 'Berlin', 'London', 'Baum', 'Sauerstoff', 'Kohlenstoff', 'Energie', 'Mathematik', 'Licht', 'Weltraum', 'Asien', 'Pazifischer Ozean', 'Atlantischer Ozean', 'Leben', 'Geschichte', 'Kunst', 'Technik', 'Chemie', 'Biologie', 'Natur', 'Nahrung', 'Klima', 'China', 'Indien', 'Australien', 'Kanada', 'Italien', 'Spanien', 'Brasilien', 'Sprache', 'Sport', 'Vulkan'],
};
export function createState(gameId: string, host: StoredPlayer, settings: unknown, now = Date.now()): WikiState {
  return { gameId, version: 1, revision: 1, generation: 1, phase: 'LOBBY', settings: checkedWikiSettings(settings),
    players: { [host.playerId]: host }, order: [host.playerId], round: 1, start: null, target: null,
    runs: {}, results: [], startAt: null, deadline: null, pausedAt: null, pausedMs: 0, expiresAt: now + TTL,
    message: '', requests: {}, usedChallenges: [] };
}
export function elapsed(s: WikiState, now = Date.now()): number { return s.startAt === null ? 0 : Math.max(0, (s.pausedAt ?? now) - s.startAt - s.pausedMs); }
const scoring = (s: WikiState) => s.settings.mode === 'tournament' ? s.settings.tournamentScoring : s.settings.mode === 'shortest' ? 'shortest' : 'sprint';
export function rankResults(results: WikiResult[], mode: 'sprint' | 'shortest') {
  results.sort((a, b) => Number(b.finishedMs !== null) - Number(a.finishedMs !== null) || (a.finishedMs !== null && b.finishedMs !== null ? mode === 'shortest' ? a.clicks - b.clicks || a.finishedMs - b.finishedMs : a.finishedMs - b.finishedMs || a.clicks - b.clicks : a.clicks - b.clicks));
  let last: WikiResult | undefined;
  results.forEach((r, i) => {
    r.place = r.finishedMs === null ? null : last && r.finishedMs === last.finishedMs && r.clicks === last.clicks ? last.place : i + 1;
    r.points = r.place === null ? 0 : [5, 3, 2, 1][r.place - 1] ?? 0;
    last = r;
  });
  return results;
}
function finishRound(s: WikiState, now: number, message: string) {
  if (!s.start || !s.target || s.results.some(r => r.round === s.round)) return;
  const durationMs = Math.min(elapsed(s, now), s.settings.timeLimitSeconds * 1000);
  const results = s.order.map(id => {
    const run = s.runs[id];
    if (run.route.length && run.route.at(-1)!.leftMs === null) run.route.at(-1)!.leftMs = run.finishedMs ?? durationMs;
    return { playerId: id, nickname: s.players[id].nickname, route: structuredClone(run.route), clicks: run.route.length - 1, finishedMs: run.finishedMs, elapsedMs: run.finishedMs ?? durationMs, place: null, points: 0, stopped: run.stopped };
  });
  s.results.push({ round: s.round, start: s.start, target: s.target, scoring: scoring(s), language: s.settings.language, durationMs, results: rankResults(results, scoring(s)) });
  s.phase = s.settings.mode === 'tournament' && s.round < s.settings.rounds ? 'RESULTS' : 'COMPLETED';
  s.deadline = null; s.pausedAt = null; s.message = message;
}
function checkEnding(s: WikiState, now: number) {
  const runs = Object.values(s.runs), finished = runs.filter(r => r.finishedMs !== null).length;
  const threshold = s.settings.ending === 'first' ? 1 : s.settings.ending === 'top3' ? Math.min(3, runs.length) : runs.length;
  // Shortest Path always gives everyone the full chance to submit a better route.
  if (runs.every(r => r.finishedMs !== null || r.stopped) || (scoring(s) === 'sprint' && s.settings.ending !== 'timer' && finished >= threshold)) finishRound(s, now, 'Race complete');
}
export function expireState(s: WikiState, now = Date.now()): boolean {
  let changed = false;
  if (now >= s.expiresAt && s.phase !== 'COMPLETED') {
    if (s.phase === 'RACING' || s.phase === 'COUNTDOWN') finishRound(s, now, 'Lobby expired');
    s.phase = 'COMPLETED'; s.message = 'Lobby expired'; s.deadline = null; changed = true;
  }
  if (!s.pausedAt && s.phase === 'COUNTDOWN' && now >= s.startAt!) { s.phase = 'RACING'; changed = true; }
  if (!s.pausedAt && s.phase === 'RACING' && now >= s.deadline!) { finishRound(s, s.deadline!, 'Time is up'); changed = true; }
  if (changed) { s.version++; s.revision++; }
  return changed;
}
export function nextDeadline(s: WikiState): number | null {
  if (s.phase === 'COMPLETED') return null;
  return Math.min(s.expiresAt, !s.pausedAt && s.phase === 'COUNTDOWN' ? s.startAt! : !s.pausedAt && s.phase === 'RACING' ? s.deadline! : Infinity);
}
async function challenge(s: WikiState, provider: ArticleProvider): Promise<{ start: WikiArticle; target: WikiArticle; label: string }> {
  const lang = s.settings.language;
  if (s.settings.selection === 'manual') {
    const start = await provider(lang, s.settings.startTitle), target = await provider(lang, s.settings.targetTitle);
    if (start.pageId === target.pageId) throw new WikiError('Start and destination must be different articles');
    return { start, target, label: 'Custom challenge · route not preverified' };
  }
  const bank = WIKI_CHALLENGES.filter(c => c.language === lang && (s.settings.difficulty === 'random' || c.difficulty === s.settings.difficulty));
  const selected = bank.find(c => c.id === s.settings.challengeId && !s.usedChallenges.includes(c.id));
  const candidates = bank.filter(c => !s.usedChallenges.includes(c.id));
  const entry = selected ?? candidates[Math.floor(Math.random() * candidates.length)] ?? bank[0];
  if (s.settings.selection === 'random' || s.usedChallenges.includes(entry.id)) {
    // A bounded forward walk supplies a concrete witnessed route, rather than two unrelated random pages.
    const seed = await provider(lang, entry.route[0]); let current = seed;
    const seen = new Set([seed.pageId]), seenTitles = new Set([seed.title]);
    const difficulty = s.settings.difficulty === 'random' ? entry.difficulty : s.settings.difficulty;
    const steps = difficulty === 'easy' ? 2 : difficulty === 'hard' ? 4 : 3;
    for (let step = 0; step < steps; step++) {
      const all = current.links.filter(t => !seenTitles.has(t) && !t.includes(':') && !/^(List of|Liste |\d)/.test(t));
      const broad = all.filter(t => familiar[lang].includes(t));
      const options = difficulty !== 'hard' && broad.length ? broad : all;
      if (!options.length) throw new WikiError('Could not generate a connected challenge. Choose a curated challenge.');
      let found = false;
      for (let attempt = 0; attempt < 3 && !found; attempt++) {
        const next = await provider(lang, options[Math.floor(Math.random() * options.length)]);
        if (!seen.has(next.pageId)) { current = next; seen.add(next.pageId); seenTitles.add(next.title); found = true; }
      }
      if (!found) throw new WikiError('Could not generate a fresh route. Please try again.');
    }
    return { start: seed, target: current, label: `Generated challenge · verified ${steps}-link example route` };
  }
  let start: WikiArticle | null = null, previous: WikiArticle | null = null;
  for (const title of entry.route) {
    if (previous && !previous.links.some(link => titleKey(link) === titleKey(title))) throw new WikiError(`The curated route “${entry.name}” has changed on Wikipedia. Try a generated or custom challenge.`, 409);
    const article = await provider(lang, title);
    start ??= article; previous = article;
  }
  s.usedChallenges.push(entry.id);
  return { start: start!, target: previous!, label: `${entry.name} · example route verified on Wikipedia` };
}
export async function applyAction(s: WikiState, id: string, action: WikiAction, now = Date.now(), provider: ArticleProvider = getArticle): Promise<boolean> {
  const p = s.players[id]; if (!p) throw new WikiError('Unknown player', 401);
  if (!action || typeof action.requestId !== 'string' || !/^[a-zA-Z0-9_-]{8,100}$/.test(action.requestId)) throw new WikiError('Missing request ID');
  if (action.generation !== s.generation || action.round !== s.round) throw new WikiError('This action belongs to an earlier race. Refresh.', 409);
  if (s.requests[id]?.includes(action.requestId)) return false;
  const navigation = action.type === 'navigate' || action.type === 'back';
  if (!navigation && p.role !== 'HOST') throw new WikiError('Only the host can use these controls', 403);
  if (!navigation && action.revision !== s.revision) throw new WikiError('The game changed. Refresh and try again.', 409);
  if (navigation) {
    if (s.phase !== 'RACING' || s.pausedAt !== null || now < s.startAt! || now >= s.deadline!) throw new WikiError('The race is not running', 409);
    const run = s.runs[id];
    if (!run || run.finishedMs !== null || run.stopped) throw new WikiError('Your race is already complete', 409);
    if (action.sequence !== run.route.length - 1) throw new WikiError('This page has changed. Refresh before navigating.', 409);
    if (run.route.length >= 201) throw new WikiError('Race safety limit reached (200 clicks)');
    const current = run.route.at(-1)!;
    const trail = run.trail ??= run.route.map(pageRef);
    let next: WikiArticle;
    if (action.type === 'back') {
      if (!s.settings.allowBack || trail.length < 2) throw new WikiError('Back navigation is disabled or no earlier article remains');
      const prev = trail[trail.length - 2]; next = await provider(s.settings.language, prev.title, prev.revision);
    } else {
      if (typeof action.title !== 'string') throw new WikiError('Choose an article link');
      const source = await provider(s.settings.language, current.title, current.revision);
      if (!source.links.includes(titleKey(action.title))) throw new WikiError('That article is not linked from your current page', 403);
      next = await provider(s.settings.language, action.title);
    }
    const ms = elapsed(s, now);
    if (action.type === 'back') trail.pop(); else trail.push(pageRef(next));
    current.leftMs = ms;
    run.route.push({ ...pageRef(next), enteredMs: ms, leftMs: null });
    if (next.pageId === s.target!.pageId) { run.finishedMs = ms; run.route.at(-1)!.leftMs = ms; }
    if ((run.route.length >= 201 || s.settings.maxClicks && run.route.length - 1 >= s.settings.maxClicks) && run.finishedMs === null) { run.stopped = true; run.route.at(-1)!.leftMs = ms; }
    checkEnding(s, now);
  } else switch (action.type) {
    case 'settings':
      if (!['LOBBY', 'READY', 'RESULTS', 'COMPLETED'].includes(s.phase)) throw new WikiError('Rules are locked during a race');
      s.settings = checkedWikiSettings(action.settings);
      if (s.phase === 'READY') { s.phase = 'LOBBY'; s.start = null; s.target = null; }
      break;
    case 'prepare': {
      if (!['LOBBY', 'READY'].includes(s.phase)) throw new WikiError('Return to the lobby before choosing a challenge');
      const pair = await challenge(s, provider);
      if (s.results.some(r => r.language === s.settings.language && r.start.pageId === pair.start.pageId && r.target.pageId === pair.target.pageId)) throw new WikiError('This pair was already played. Choose a new start or destination, or generate a fresh challenge.');
      s.start = pageRef(pair.start); s.target = pageRef(pair.target); s.message = pair.label; s.phase = 'READY'; break;
    }
    case 'start':
      if (s.phase !== 'READY' || !s.start || !s.target) throw new WikiError('Prepare a challenge first');
      s.phase = 'COUNTDOWN'; s.startAt = now + 5000; s.deadline = s.startAt + s.settings.timeLimitSeconds * 1000;
      s.pausedAt = null; s.pausedMs = 0; s.runs = {};
      for (const playerId of s.order) s.runs[playerId] = { route: [{ ...s.start, enteredMs: 0, leftMs: null }], trail: [s.start], finishedMs: null, stopped: false, requestIds: [] };
      break;
    case 'pause':
      if (s.phase !== 'RACING' || s.pausedAt !== null) throw new WikiError('Only a running race can be paused');
      s.pausedAt = now; break;
    case 'resume':
      if (s.pausedAt === null) throw new WikiError('The race is not paused');
      s.deadline! += now - s.pausedAt; s.pausedMs += now - s.pausedAt; s.pausedAt = null; break;
    case 'endRound':
      if (!['RACING', 'COUNTDOWN'].includes(s.phase)) throw new WikiError('No race is running');
      finishRound(s, now, 'Round ended by host'); break;
    case 'next':
      if (s.phase !== 'RESULTS') throw new WikiError('No next tournament round');
      s.round++; s.phase = 'LOBBY'; s.start = null; s.target = null; s.startAt = null; s.runs = {}; break;
    case 'restart': {
      if (!['RESULTS', 'COMPLETED'].includes(s.phase)) throw new WikiError('End the race before restarting');
      const fresh = createState(s.gameId, s.players[s.order[0]], s.settings, now);
      Object.assign(s, fresh, { players: s.players, order: s.order, generation: s.generation + 1, version: s.version, revision: s.revision }); break;
    }
    case 'end':
      if (['RACING', 'COUNTDOWN'].includes(s.phase)) finishRound(s, now, 'Game ended by host');
      s.phase = 'COMPLETED'; s.deadline = null; s.pausedAt = null; s.message = 'Game ended by host'; break;
    default: throw new WikiError('Unknown action');
  }
  (s.requests[id] ??= []).push(action.requestId); s.requests[id] = s.requests[id].slice(-256);
  s.version++; s.revision++; s.expiresAt = now + TTL;
  return true;
}
export function serializeForPlayer(s: WikiState, id: string, now = Date.now()): WikiView {
  const run = s.runs[id];
  const live = rankResults(s.order.map(playerId => { const r = s.runs[playerId]; return { playerId, nickname: '', route: [], clicks: r ? r.route.length - 1 : 0, finishedMs: r?.finishedMs ?? null, elapsedMs: 0, place: null, points: 0, stopped: r?.stopped ?? false }; }), scoring(s));
  return { gameId: s.gameId, gameType: 'wikipedia-race', version: s.version, revision: s.revision, generation: s.generation, phase: s.phase,
    settings: { ...s.settings }, players: s.order.map(playerId => { const r = live.find(r => r.playerId === playerId)!; const p = s.players[playerId]; return { playerId, nickname: p.nickname, role: p.role, connected: p.connected, clicks: r.clicks, finishedMs: r.finishedMs, place: r.place, stopped: r.stopped, total: s.results.reduce((total, round) => total + (round.results.find(r => r.playerId === playerId)?.points ?? 0), 0) }; }),
    yourPlayerId: id, round: s.round, start: s.start, target: s.target, current: run?.route.at(-1) ? pageRef(run.route.at(-1)!) : null,
    sequence: run ? run.route.length - 1 : 0, canBack: s.settings.allowBack && (run?.trail?.length ?? run?.route.length ?? 0) > 1, route: run ? structuredClone(run.route) : [], startAt: s.startAt, deadline: s.deadline,
    paused: s.pausedAt !== null, elapsedMs: elapsed(s, now), serverNow: now, results: ['RESULTS', 'COMPLETED'].includes(s.phase) ? structuredClone(s.results) : [], message: s.message };
}
