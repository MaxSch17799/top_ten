import assert from 'node:assert/strict';
import { getArticle } from '../backend-do/src/wikipediaRace/articles.js';
import { WIKI_CHALLENGES } from '../shared/wikipediaRace.js';
import { createState, applyAction } from '../backend-do/src/wikipediaRace/engine.js';

for (const [language, title] of [['en', 'Einstein'], ['de', 'Mond'], ['en', 'Mercury']] as const) {
  const start = Date.now(), a = await getArticle(language, title);
  assert.ok(a.html.includes('<p>'));
  assert.ok(a.links.length > 20);
  assert.ok(!/<script|onerror=|javascript:/i.test(a.html));
  if (title === 'Einstein') { assert.equal(a.title, 'Albert Einstein'); assert.ok(a.html.includes('<img')); assert.ok(a.html.includes('infobox')); assert.ok(a.mediaCredits?.length); }
  if (title === 'Mond') assert.ok(a.html.includes('<table'));
  const next = await getArticle(language, a.links.find(t => t === (language === 'en' ? 'Physics' : 'Erde')) ?? a.links[0]);
  assert.notEqual(a.pageId, next.pageId);
  console.log(`${language}: ${title} → ${a.title} (${a.links.length} legal links, ${a.html.length} HTML chars, ${Date.now() - start}ms), followed → ${next.title}`);
}
if (process.argv.includes('--generated')) for (const language of ['en', 'de'] as const) {
  const s = createState('1234', { playerId: 'probe', nickname: 'Probe', token: 'probe-only', role: 'HOST', connected: true }, { language, selection: 'random', difficulty: 'easy' });
  await applyAction(s, 'probe', { type: 'prepare', requestId: crypto.randomUUID(), generation: s.generation, round: s.round, revision: s.revision });
  assert.equal(s.phase, 'READY'); assert.notEqual(s.start!.pageId, s.target!.pageId);
  console.log(`Verified generated ${language} challenge: ${s.start!.title} → ${s.target!.title} (${s.message})`);
}
if (process.argv.includes('--challenges')) for (const challenge of WIKI_CHALLENGES) {
  let previous;
  for (const title of challenge.route) {
    if (previous) assert.ok(previous.links.includes(title), `${challenge.id}: ${previous.title} → ${title} is missing`);
    previous = await getArticle(challenge.language, title);
  }
  console.log(`Verified challenge ${challenge.id}: ${challenge.route.join(' → ')}`);
}
