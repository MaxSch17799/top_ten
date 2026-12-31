import { test, expect, type APIRequestContext, type Page } from '@playwright/test';
import { DEFAULT_WIKI_SETTINGS, type WikiView } from '../../shared/wikipediaRace';
const backend = process.env.WIKI_TEST_BACKEND ?? 'http://127.0.0.1:8787';
type Session = { gameId: string; playerId: string; playerToken: string; role: 'HOST' | 'PLAYER'; hostToken?: string };
async function view(api: APIRequestContext, s: Session): Promise<WikiView> { const r = await api.get(`${backend}/api/game/${s.gameId}/state?token=${s.playerToken}`); expect(r.status()).toBe(200); return r.json(); }
async function act(api: APIRequestContext, session: Session, type: string, extra = {}) {
  const s = await view(api, session); const r = await api.post(`${backend}/api/game/${s.gameId}/action`, { headers: { Authorization: `Bearer ${session.playerToken}` }, data: { type, requestId: crypto.randomUUID(), generation: s.generation, round: s.round, revision: s.revision, ...extra } }); expect(r.status(), await r.text()).toBe(200);
}
async function open(page: Page, s: Session) { await page.goto('/'); await page.evaluate(s => localStorage.setItem(`party-session-${s.gameId}`, JSON.stringify(s)), s); await page.goto(`/g/${s.gameId}`); }
async function noOverflow(page: Page) { expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true); }
async function link(page: Page, title: string) { await page.locator(`.wiki-article-content a[data-wiki-title="${title}"]`).first().click(); await expect(page.locator('.wiki-reader h1')).toHaveText(title, { timeout: 25000 }); }

test('real English Wikipedia: two devices, countdown, independent routes, pause, refresh and animated comparison', async ({ page, browser, request }) => {
  test.setTimeout(120000);
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/'); await page.getByRole('link', { name: /Wikipedia Race/ }).click();
  await page.getByLabel('Your nickname').fill('Anna'); await page.getByRole('button', { name: 'Create Wikipedia Race lobby' }).click();
  await expect(page.getByRole('button', { name: 'Prepare challenge' })).toBeVisible();
  const host: Session = await page.evaluate(() => JSON.parse(localStorage.getItem('top10-top10-session')!));
  const guestContext = await browser.newContext({ viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true });
  try {
    await page.getByRole('button', { name: 'Invite friends' }).click(); await expect(page.getByAltText('Join link QR code')).toBeVisible(); await page.getByRole('button', { name: 'Close invite panel' }).click();
    const guest = await guestContext.newPage(); guest.on('pageerror', e => errors.push(e.message)); await guest.goto(`/g/${host.gameId}`); await guest.getByLabel('Your nickname').fill('Ben'); await guest.getByRole('button', { name: 'Join race' }).click();
    await expect(page.locator('.wiki-roster')).toContainText('Ben');
    await page.getByLabel('Difficulty', { exact: true }).selectOption('easy'); await page.getByText('House rules', { exact: true }).click(); await page.getByLabel(/Allow backtracking/).check(); await page.getByRole('button', { name: 'Save race settings' }).click();
    await expect.poll(async () => (await view(request, host)).settings.difficulty).toBe('easy');
    await page.getByRole('button', { name: 'Prepare challenge' }).click(); await expect(page.getByRole('button', { name: 'Start the countdown' })).toBeVisible({ timeout: 30000 });
    await page.screenshot({ path: 'test-results/wiki-lobby-desktop.png', fullPage: true });
    await page.getByRole('button', { name: 'Start the countdown' }).click(); await expect(page.locator('.wiki-countdown')).toBeVisible(); await expect(page.locator('.wiki-article-content')).toHaveCount(0);
    await expect(page.locator('.wiki-reader h1')).toHaveText('Earth', { timeout: 25000 }); await expect(guest.locator('.wiki-reader h1')).toHaveText('Earth', { timeout: 25000 });
    const mutations = await page.locator('.wiki-article-content').evaluate(async element => { let count = 0; const observer = new MutationObserver(() => count++); observer.observe(element, { childList: true }); await new Promise(resolve => setTimeout(resolve, 550)); observer.disconnect(); return count; }); expect(mutations).toBe(0);
    await expect(page.locator('.wiki-article-content img').first()).toBeVisible();
    const before = await view(request, host); const forged = await request.post(`${backend}/api/game/${host.gameId}/action`, { headers: { Authorization: `Bearer ${host.playerToken}` }, data: { type: 'navigate', requestId: crypto.randomUUID(), generation: before.generation, round: before.round, sequence: 0, title: 'NonexistentForgedJump' } }); expect(forged.status()).toBe(403);
    await link(page, 'Moon'); await expect(guest.locator('.wiki-reader h1')).toHaveText('Earth');
    await page.reload(); await expect(page.locator('.wiki-reader h1')).toHaveText('Moon', { timeout: 25000 }); expect((await view(request, host)).sequence).toBe(1);
    await page.getByLabel('Host race controls').click(); await page.getByRole('button', { name: 'Pause race', exact: true }).click(); await expect(guest.getByRole('status')).toContainText('paused');
    await guest.locator('.wiki-article-content a[data-wiki-title="Moon"]').first().click(); await expect(guest.locator('.wiki-reader h1')).toHaveText('Earth');
    await page.getByLabel('Host race controls').click(); await page.getByRole('button', { name: 'Resume race' }).click(); await expect(guest.locator('.wiki-notice')).toHaveCount(0);
    await page.getByRole('button', { name: /Back · \+1 click/ }).click(); await expect(page.locator('.wiki-reader h1')).toHaveText('Earth', { timeout: 25000 });
    await expect(page.getByRole('button', { name: /Back · \+1 click/ })).toBeDisabled(); expect((await view(request, host)).sequence).toBe(2); await link(page, 'Moon');
    await guest.screenshot({ path: 'test-results/wiki-reader-mobile.png' }); await noOverflow(guest);
    await page.screenshot({ path: 'test-results/wiki-reader-desktop.png' });
    await page.locator('.wiki-article-content a[data-wiki-title="Apollo 11"]').first().click(); await expect(page.locator('.wiki-finish')).toContainText('Destination reached', { timeout: 25000 });
    await expect(page.locator('.wiki-replay')).toHaveCount(0);
    await link(guest, 'Moon'); await guest.locator('.wiki-article-content a[data-wiki-title="Apollo 11"]').first().click();
    await expect(page.locator('.wiki-scoreboard tbody tr')).toHaveCount(2, { timeout: 25000 });
    await expect(page.locator('.wiki-scoreboard')).toContainText('Finished');
    await page.getByRole('button', { name: '▶ Play', exact: true }).click(); await expect(page.getByRole('button', { name: 'Ⅱ Pause', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Ⅱ Pause', exact: true }).click(); await page.getByLabel('Replay speed').selectOption('8'); await page.getByLabel('Replay position').fill('1000');
    await expect(page.locator('.wiki-replay svg')).toBeVisible(); await page.getByRole('button', { name: '↺ Restart' }).click();
    await page.screenshot({ path: 'test-results/wiki-results-desktop.png', fullPage: true });
    await guest.setViewportSize({ width: 320, height: 700 }); await noOverflow(guest); await guest.screenshot({ path: 'test-results/wiki-results-small-phone.png', fullPage: true });
    expect(errors).toEqual([]);
  } finally { await act(request, host, 'end'); await guestContext.close(); }
});

test('German Wikipedia, Unicode titles, mobile layouts, shortest path and tournament rounds', async ({ browser, request }) => {
  test.setTimeout(120000);
  const r = await request.post(`${backend}/api/game/create`, { data: { gameType: 'wikipedia-race', hostNickname: 'Mäx', settings: { ...DEFAULT_WIKI_SETTINGS, language: 'de', mode: 'tournament', tournamentScoring: 'shortest', rounds: 2, selection: 'manual', startTitle: 'Erde', targetTitle: 'Mond' } } });
  expect(r.status()).toBe(200); const host = await r.json() as Session;
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' }); const page = await context.newPage();
  try {
    await open(page, host); await act(request, host, 'prepare'); await act(request, host, 'start');
    await expect(page.locator('.wiki-reader h1')).toHaveText('Erde', { timeout: 25000 }); await noOverflow(page); await page.locator('.wiki-article-content a[data-wiki-title="Mond"]').first().click();
    await expect(page.locator('.wiki-scoreboard')).toContainText('Mäx'); await expect(page.locator('.wiki-standings')).toContainText('5 pts');
    await page.getByRole('button', { name: 'Prepare next race' }).click();
    const settings = { ...(await view(request, host)).settings, startTitle: 'München', targetTitle: 'Deutschland' };
    await act(request, host, 'settings', { settings }); await act(request, host, 'prepare'); await act(request, host, 'start');
    await expect(page.locator('.wiki-reader h1')).toHaveText('München', { timeout: 25000 }); await page.setViewportSize({ width: 768, height: 1024 }); await noOverflow(page); await page.locator('.wiki-article-content a[data-wiki-title="Deutschland"]').first().click();
    await expect(page.getByRole('heading', { name: 'Tournament standings' })).toBeVisible(); await expect(page.locator('.wiki-standings')).toContainText('10 pts');
    await page.getByLabel('Race', { exact: true }).selectOption('1'); await expect(page.locator('.wiki-results-hero')).toContainText('Erde');
    await page.reload(); await expect(page.locator('.wiki-standings')).toContainText('10 pts');
  } finally { await act(request, host, 'end'); await context.close(); }
});
