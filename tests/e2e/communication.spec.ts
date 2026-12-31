import { test, expect, type APIRequestContext, type Browser, type Page } from '@playwright/test';
import { GAME_TYPES } from '../../shared/games';

const backend = 'http://127.0.0.1:8787';
type Seat = { gameId: string; playerId: string; playerToken: string; role: 'HOST' | 'PLAYER' };
async function create(api: APIRequestContext, gameType = 'skyjo') {
  const r = await api.post(`${backend}/api/game/create`, { data: { gameType, hostNickname: 'Alex', ...(gameType === 'top10' ? { questionBankId: 'classic_v1' } : {}) } });
  expect(r.status(), await r.text()).toBe(200); return { ...await r.json(), role: 'HOST' } as Seat;
}
async function join(api: APIRequestContext, host: Seat) {
  const r = await api.post(`${backend}/api/game/${host.gameId}/join`, { data: { nickname: 'Sam' } });
  expect(r.status()).toBe(200); return { ...await r.json(), gameId: host.gameId, role: 'PLAYER' } as Seat;
}
async function open(browser: Browser, seat: Seat, mobile = false) {
  const context = await browser.newContext({ viewport: { width: mobile ? 360 : 1280, height: mobile ? 780 : 900 }, isMobile: mobile, hasTouch: mobile });
  await context.addInitScript(s => { localStorage.setItem(`party-session-${s.gameId}`, JSON.stringify(s)); localStorage.setItem('fishy-ui-language', 'en'); }, seat);
  await context.addInitScript(() => {
    const Native = window.WebSocket, sockets: WebSocket[] = [];
    (window as unknown as { testSockets: WebSocket[] }).testSockets = sockets;
    window.WebSocket = class extends Native { constructor(url: string | URL, protocols?: string | string[]) { super(url, protocols); sockets.push(this); } };
  });
  const page = await context.newPage(), errors: string[] = [];
  const active = () => page.evaluate(() => (window as unknown as { testSockets: WebSocket[] }).testSockets.filter(socket => socket.url.includes('/api/game/') && socket.readyState === WebSocket.OPEN).length);
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(`/g/${seat.gameId}`);
  await expect(page.locator('.room-chat-toolbar').getByRole('button', { name: 'Chat', exact: true })).toBeVisible();
  await expect.poll(active).toBe(1);
  return { context, page, active, errors };
}
const launcher = (page: Page) => page.locator('.room-chat-toolbar').getByRole('button', { name: /^Chat/ });
const panel = (page: Page) => page.getByRole('dialog', { name: 'Chat', exact: true });
const send = async (page: Page, text: string) => { await panel(page).getByLabel('Message', { exact: true }).fill(text); await panel(page).getByRole('button', { name: 'Send', exact: true }).click(); };

test('shared chat: two players, unread, independent host switches, history clear and mobile focus/drafts', async ({ browser, request }) => {
  const host = await create(request), guest = await join(request, host);
  const a = await open(browser, host), b = await open(browser, guest, true);
  try {
    await launcher(a.page).click();
    await send(a.page, '<b>Hello table 😊</b>');
    await expect(launcher(b.page)).toContainText('1');
    await launcher(b.page).click();
    await expect(panel(b.page).getByRole('log')).toContainText('<b>Hello table 😊</b>');
    await expect(panel(b.page).getByRole('log').locator('b')).toHaveCount(0);
    await expect(panel(b.page).getByRole('button', { name: 'Close', exact: true })).toBeFocused();
    expect(await b.page.locator('.room-chat + div').evaluate((el: HTMLElement) => el.inert)).toBe(true);
    await panel(b.page).getByLabel('Message', { exact: true }).fill('A draft while playing');
    await panel(b.page).getByRole('button', { name: 'Return to game', exact: true }).click();
    await expect(launcher(b.page)).toBeFocused();
    await launcher(b.page).click();
    await expect(panel(b.page).getByLabel('Message', { exact: true })).toHaveValue('A draft while playing');
    await b.page.setViewportSize({ width: 320, height: 500 });
    await expect(panel(b.page).getByRole('button', { name: 'Send', exact: true })).toBeInViewport();
    await expect(panel(b.page).getByRole('button', { name: 'Close', exact: true })).toBeInViewport();
    expect(await b.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await panel(b.page).getByLabel('Message', { exact: true }).press('Escape');

    await panel(a.page).locator('summary').click();
    await panel(a.page).getByLabel('Text chat', { exact: true }).click();
    await expect(panel(a.page).getByLabel('Text chat', { exact: true })).not.toBeChecked();
    await launcher(b.page).click();
    await expect(panel(b.page).getByLabel('Message', { exact: true })).toBeDisabled();
    await expect(b.page.locator('.room-chat-toolbar').getByRole('button', { name: 'Reactions', exact: true })).toBeEnabled();
    await panel(a.page).getByLabel('Reactions', { exact: true }).click();
    await expect(panel(a.page).getByLabel('Reactions', { exact: true })).not.toBeChecked();
    await expect(b.page.locator('.room-chat-toolbar').getByRole('button', { name: 'Reactions', exact: true })).toBeDisabled();
    // The host quota is independent of text, but still intentionally bounded.
    const controlReady = Date.now() + 1100;
    await expect.poll(() => Date.now(), { intervals: [300] }).toBeGreaterThan(controlReady);
    await panel(a.page).getByRole('button', { name: 'Clear history', exact: true }).click();
    await panel(a.page).getByRole('button', { name: 'Clear', exact: true }).click();
    await expect(panel(b.page).getByRole('log')).toContainText('No messages yet');
    await b.page.screenshot({ path: 'test-results/communication-mobile.png' });
    expect(await a.active()).toBe(1); expect(await b.active()).toBe(1); expect([...a.errors, ...b.errors]).toEqual([]);
  } finally { await a.context.close(); await b.context.close(); }
});

test('socket acknowledgement survives lost HTTP; next draft, quiet mode and ephemeral reactions remain independent', async ({ browser, request }) => {
  const host = await create(request), guest = await join(request, host), a = await open(browser, host), b = await open(browser, guest);
  try {
    await launcher(a.page).click();
    let release!: () => void, captured = false;
    const hold = new Promise<void>(resolve => { release = resolve; });
    await a.page.route(`**/api/game/${host.gameId}/communication`, async route => {
      if (route.request().method() !== 'POST') return route.continue();
      const response = await route.fetch(); expect(response.status()).toBe(200); captured = true;
      await hold; await route.abort('connectionreset');
    });
    await send(a.page, 'Deliver once even without HTTP');
    await expect.poll(() => captured).toBe(true);
    await expect(panel(a.page).getByRole('log')).toContainText('Deliver once even without HTTP');
    await panel(a.page).getByLabel('Message', { exact: true }).fill('The next draft'); release();
    await expect(panel(a.page).locator('.room-chat-pending')).toHaveCount(0);
    await expect(panel(a.page).getByLabel('Message', { exact: true })).toHaveValue('The next draft');
    await a.page.unroute(`**/api/game/${host.gameId}/communication`);
    await a.page.locator('.room-chat-toolbar').getByRole('button', { name: 'Reactions', exact: true }).click();
    await a.page.getByRole('button', { name: 'happy', exact: true }).click();
    await expect(b.page.locator('.room-chat-reaction')).toHaveCount(1);
    await b.page.getByLabel('Quiet mode', { exact: true }).check();
    await expect(b.page.locator('.room-chat-reaction')).toHaveCount(0);
    await send(a.page, 'Quietly available in the log');
    await expect(launcher(b.page)).toHaveText('Chat');
    await b.page.getByLabel('Quiet mode', { exact: true }).uncheck();
    await expect(launcher(b.page)).toHaveText('Chat');
    await b.page.reload(); await launcher(b.page).click();
    await expect(panel(b.page).getByRole('log').locator('article')).toHaveCount(2);
    await expect(b.page.locator('.room-chat-reaction')).toHaveCount(0);
  } finally { await a.context.close(); await b.context.close(); }
});

test('reactive same-tab joining binds chat; an invalid saved seat requires explicit recovery', async ({ page, request }) => {
  const host = await create(request);
  await page.addInitScript(id => {
    localStorage.setItem(`party-session-${id}`, JSON.stringify({ gameId: id, playerToken: 'invalid', playerId: 'invalid', role: 'PLAYER' }));
    localStorage.setItem('party-session-9999', JSON.stringify({ gameId: '9999', playerToken: 'untouched' }));
  }, host.gameId);
  await page.goto(`/g/${host.gameId}`);
  await expect(page.getByText('Saved seat unavailable', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Forget this seat and try joining', exact: true }).click();
  await page.getByLabel('Your nickname', { exact: true }).fill('New seat');
  await page.getByRole('button', { name: 'Join lobby', exact: true }).click();
  await expect(launcher(page)).toBeVisible();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('party-session-9999')!).playerToken)).toBe('untouched');
  await launcher(page).click(); await send(page, 'New identity connects without reload');
  await expect(panel(page).getByRole('log')).toContainText('New identity connects without reload');
});

test('read-only TV displays never mount a conversation or fetch the transcript', async ({ page, request }) => {
  const host = await create(request);
  const state = await (await request.get(`${backend}/api/game/${host.gameId}/state?token=${host.playerToken}`)).json();
  let communicationRequests = 0;
  page.on('request', r => { if (new URL(r.url()).pathname === `/api/game/${host.gameId}/communication`) communicationRequests++; });
  await page.goto(state.displayUrl);
  await expect(page.locator('.sky-display')).toBeVisible();
  await expect(page.locator('.room-chat')).toHaveCount(0);
  expect(communicationRequests).toBe(0);
});

test('a gameplay decision updates the open mobile drawer without a new chat message or losing its draft', async ({ browser, request }) => {
  const host = await create(request), guest = await join(request, host), a = await open(browser, host), b = await open(browser, guest, true);
  let release!: () => void;
  const hold = new Promise<void>(resolve => { release = resolve; });
  try {
    await launcher(b.page).click(); await panel(b.page).getByLabel('Message', { exact: true }).fill('I can come back to this');
    await a.page.route(`**/api/game/${host.gameId}/communication`, async route => { if (route.request().method() === 'GET') await hold; await route.continue(); });
    await a.page.getByRole('button', { name: 'Start Skyjo', exact: true }).click();
    await expect(a.page.locator('.sky-slide:not([inert])').getByRole('button', { name: /Reveal Row 1, column 1/ })).toBeEnabled();
    release();
    await expect(panel(b.page).getByRole('status')).toContainText('Your action needed');
    await expect(panel(b.page).getByLabel('Message', { exact: true })).toHaveValue('I can come back to this');
    await panel(b.page).getByRole('button', { name: 'Return to game', exact: true }).click();
    await expect(panel(b.page)).toHaveCount(0);
    await expect(b.page.locator('.sky-slide:not([inert])').getByRole('button', { name: /Reveal Row 1, column 1/ })).toBeEnabled();
  } finally { release(); await a.context.close(); await b.context.close(); }
});

test('reconnect replaces missed clear and host settings even when no later message exists', async ({ browser, request }) => {
  const host = await create(request), guest = await join(request, host), a = await open(browser, host), b = await open(browser, guest);
  try {
    await launcher(a.page).click(); await send(a.page, 'Remove while disconnected');
    await launcher(b.page).click(); await expect(panel(b.page).getByRole('log')).toContainText('Remove while disconnected');
    await b.context.setOffline(true);
    await panel(a.page).locator('summary').click();
    await panel(a.page).getByLabel('Text chat', { exact: true }).click();
    await expect(panel(a.page).getByLabel('Text chat', { exact: true })).not.toBeChecked();
    await panel(a.page).getByRole('button', { name: 'Clear history', exact: true }).click();
    await panel(a.page).getByRole('button', { name: 'Clear', exact: true }).click();
    await expect(panel(a.page).getByRole('log')).toContainText('No messages yet');
    await b.context.setOffline(false);
    await expect(panel(b.page).getByRole('log')).toContainText('No messages yet');
    await expect(panel(b.page).getByLabel('Message', { exact: true })).toBeDisabled();
    await expect.poll(b.active).toBe(1);
  } finally { await a.context.close(); await b.context.close(); }
});

for (const gameType of GAME_TYPES) {
  test(`${gameType}: homepage lobby code finds the game and reuses a saved seat`, async ({ page, request }) => {
    const seat = await create(request, gameType);
    await page.addInitScript(s => localStorage.setItem(`party-session-${s.gameId}`, JSON.stringify(s)), seat);
    let lookups = 0, joins = 0;
    page.on('request', r => { if (r.url().endsWith(`/api/game/${seat.gameId}/info`)) lookups++; if (r.url().endsWith(`/api/game/${seat.gameId}/join`)) joins++; });
    await page.goto('/'); await page.getByLabel('Lobby number', { exact: true }).fill(seat.gameId); await page.getByRole('button', { name: 'Join lobby', exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/g/${seat.gameId}$`));
    await expect.poll(() => lookups).toBeGreaterThan(0);
    if (gameType === 'wavelength') await expect(page.getByRole('button', { name: 'Start game', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: /^Chat/ })).toHaveCount(gameType === 'wavelength' ? 0 : 1);
    // StrictMode may repeat effects; lookup stays in GameRoute and never triggers admission.
    expect(lookups).toBeGreaterThan(0); expect(lookups).toBeLessThanOrEqual(2); expect(joins).toBe(0);
    await expect(page.getByRole('heading', { name: 'Finding your game…' })).toHaveCount(0);
  });
}

test('code entry preserves leading zeroes, rejects incomplete input and separates missing rooms from network failure', async ({ page }) => {
  await page.route('**/api/game/0042/info', route => route.fulfill({ status: 404, body: 'Game not found' }));
  await page.goto('/'); await page.getByLabel('Lobby number', { exact: true }).fill('42'); await page.getByRole('button', { name: 'Join lobby', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Enter exactly four digits');
  await page.getByLabel('Lobby number', { exact: true }).fill(' 0042 '); await page.getByLabel('Lobby number', { exact: true }).press('Enter');
  await expect(page).toHaveURL(/\/g\/0042$/); await expect(page.getByRole('status')).toContainText('Lobby not found');
  await page.route('**/api/game/0042/info', route => route.abort('connectionrefused'));
  await page.getByRole('button', { name: 'Retry connection', exact: true }).click(); await expect(page.getByRole('status')).toContainText('Connection unavailable');
});
