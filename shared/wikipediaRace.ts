export type WikiLanguage = 'en' | 'de';
export type WikiMode = 'sprint' | 'shortest' | 'tournament';
export type WikiDifficulty = 'easy' | 'medium' | 'hard' | 'random';
export interface WikiSettings {
  mode: WikiMode;
  language: WikiLanguage;
  difficulty: WikiDifficulty;
  selection: 'curated' | 'random' | 'manual';
  challengeId: string;
  startTitle: string;
  targetTitle: string;
  rounds: number;
  timeLimitSeconds: number;
  ending: 'first' | 'top3' | 'all' | 'timer';
  tournamentScoring: 'sprint' | 'shortest';
  allowBack: boolean;
  maxClicks: number;
}
export const DEFAULT_WIKI_SETTINGS: WikiSettings = {
  mode: 'sprint', language: 'en', difficulty: 'medium', selection: 'curated', challengeId: '',
  startTitle: '', targetTitle: '', rounds: 3, timeLimitSeconds: 300, ending: 'all',
  tournamentScoring: 'sprint', allowBack: false, maxClicks: 0,
};
export function checkedWikiSettings(value: unknown): WikiSettings {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid Wikipedia Race settings');
  const s = { ...DEFAULT_WIKI_SETTINGS, ...value } as WikiSettings;
  for (const [key, options] of Object.entries({ mode: ['sprint', 'shortest', 'tournament'], language: ['en', 'de'], difficulty: ['easy', 'medium', 'hard', 'random'], selection: ['curated', 'random', 'manual'], ending: ['first', 'top3', 'all', 'timer'], tournamentScoring: ['sprint', 'shortest'] })) {
    if (!options.includes(String(s[key as keyof WikiSettings]))) throw new Error(`Invalid ${key}`);
  }
  for (const [key, min, max] of [['rounds', 1, 10], ['timeLimitSeconds', 30, 1800], ['maxClicks', 0, 100]] as const) {
    if (!Number.isInteger(s[key]) || s[key] < min || s[key] > max) throw new Error(`Invalid ${key}`);
  }
  for (const key of ['startTitle', 'targetTitle', 'challengeId'] as const) {
    if (typeof s[key] !== 'string' || s[key].length > 255) throw new Error(`Invalid ${key}`);
    s[key] = s[key].trim();
  }
  if (typeof s.allowBack !== 'boolean') throw new Error('Invalid back navigation setting');
  return s;
}
export interface WikiPage { pageId: number; revision: number; title: string }
export interface WikiArticle extends WikiPage { language: WikiLanguage; html: string; links: string[]; sourceUrl: string; mediaCredits?: { title: string; url: string }[] }
export interface WikiVisit extends WikiPage { enteredMs: number; leftMs: number | null }
export interface WikiResult {
  playerId: string; nickname: string; route: WikiVisit[]; clicks: number;
  finishedMs: number | null; elapsedMs: number; place: number | null; points: number; stopped: boolean;
}
export interface WikiRound {
  round: number; start: WikiPage; target: WikiPage; scoring: 'sprint' | 'shortest'; language?: WikiLanguage;
  durationMs: number; results: WikiResult[];
}
export interface WikiPlayer {
  playerId: string; nickname: string; role: 'HOST' | 'PLAYER'; connected: boolean; total: number;
  clicks: number; finishedMs: number | null; place: number | null; stopped: boolean;
}
export interface WikiView {
  gameId: string; gameType: 'wikipedia-race'; version: number; generation: number; revision: number;
  phase: 'LOBBY' | 'READY' | 'COUNTDOWN' | 'RACING' | 'RESULTS' | 'COMPLETED';
  settings: WikiSettings; players: WikiPlayer[]; yourPlayerId: string;
  round: number; start: WikiPage | null; target: WikiPage | null; current: WikiPage | null;
  sequence: number; canBack: boolean; route: WikiVisit[]; startAt: number | null; deadline: number | null;
  paused: boolean; elapsedMs: number; serverNow: number; results: WikiRound[]; message: string;
}
export interface WikiAction {
  type: 'settings' | 'prepare' | 'start' | 'navigate' | 'back' | 'pause' | 'resume' | 'endRound' | 'next' | 'restart' | 'end';
  requestId: string; generation: number; round: number;
  revision?: number; sequence?: number; title?: string; settings?: WikiSettings;
}
export interface WikiChallenge { id: string; language: WikiLanguage; difficulty: Exclude<WikiDifficulty, 'random'>; name: string; route: string[] }
// Candidate routes are revalidated against live Wikipedia before becoming a race.
export const WIKI_CHALLENGES: WikiChallenge[] = [
  { id: 'en-space', language: 'en', difficulty: 'easy', name: 'A small step', route: ['Earth', 'Moon', 'Apollo 11'] },
  { id: 'en-science', language: 'en', difficulty: 'medium', name: 'A universe of ideas', route: ['Albert Einstein', 'Physics', 'Astronomy', 'Moon'] },
  { id: 'en-world', language: 'en', difficulty: 'hard', name: 'Around the world', route: ['Chocolate', 'Mesoamerica', 'Mexico', 'Pacific Ocean', 'Japan'] },
  { id: 'de-space', language: 'de', difficulty: 'easy', name: 'Ein kleiner Schritt', route: ['Erde', 'Mond', 'Apollo 11'] },
  { id: 'de-science', language: 'de', difficulty: 'medium', name: 'Ein Universum voller Ideen', route: ['Albert Einstein', 'Sonne', 'Sonnensystem', 'Mond'] },
  { id: 'de-world', language: 'de', difficulty: 'hard', name: 'Einmal um die Welt', route: ['Schokolade', 'Mexiko', 'Pazifischer Ozean', 'Japan'] },
];
export function wikiTime(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(seconds / 60).toString().padStart(2, '0')}:${(seconds % 60).toString().padStart(2, '0')}`;
}
