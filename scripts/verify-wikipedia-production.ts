import assert from 'node:assert/strict';
import { DEFAULT_WIKI_SETTINGS, type WikiAction, type WikiArticle, type WikiView } from '../shared/wikipediaRace.js';

// Explicit URL required: this creates and ends only new QA lobbies.
const backend = process.argv[2];
if (!backend || !/^https?:\/\//.test(backend)) throw new Error('Usage: npx tsx scripts/verify-wikipedia-production.ts <backend-url>');
async function json<T>(path: string, body?: unknown, token?: string): Promise<T> {
  const response = await fetch(`${backend}${path}`, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(30000) });
  const data = await response.json(); assert.equal(response.status, 200, JSON.stringify(data)); return data as T;
}
for (const language of ['en', 'de'] as const) {
  const start = language === 'en' ? 'Earth' : 'Erde', target = language === 'en' ? 'Moon' : 'Mond';
  const seat = await json<{ gameId: string; playerToken: string }>('/api/game/create', { gameType: 'wikipedia-race', hostNickname: 'Wikipedia QA', settings: { ...DEFAULT_WIKI_SETTINGS, language, mode: 'shortest', selection: 'manual', startTitle: start, targetTitle: target, timeLimitSeconds: 60 } });
  const path = `/api/game/${seat.gameId}`, token = seat.playerToken;
  const state = () => json<WikiView>(`${path}/state`, undefined, token);
  const action = async (type: WikiAction['type'], extra: Partial<WikiAction> = {}) => {
    const s = await state(), body = { type, requestId: crypto.randomUUID(), generation: s.generation, revision: s.revision, round: s.round, ...extra };
    await json(`${path}/action`, body, token); return body;
  };
  try {
    await action('prepare'); await action('start'); const countdown = await state();
    await new Promise(resolve => setTimeout(resolve, Math.max(0, countdown.startAt! - countdown.serverNow + 100)));
    const article = await json<WikiArticle>(`${path}/article`, undefined, token);
    assert.equal(article.title, start); assert.ok(article.html.includes('<p>')); assert.ok(article.links.includes(target));
    const move = await action('navigate', { sequence: 0, title: target });
    const finished = await state(); assert.equal(finished.phase, 'COMPLETED');
    assert.equal(finished.results[0].results[0].clicks, 1); assert.equal(finished.results[0].results[0].route.length, 2);
    await json(`${path}/action`, move, token); assert.equal((await state()).results[0].results[0].clicks, 1);
    console.log(`Live ${language}: ${start} → ${target}, real HTML ${article.html.length} chars, server-validated finish and duplicate recovery OK. QA room ${seat.gameId} completed.`);
  } finally { await action('end'); }
}
