import { test, expect, type APIRequestContext, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { DEFAULT_POMPEN_SETTINGS, type PompenSettings, type PompenView } from '../../shared/pompenOfVerzuipen';

const backend = process.env.POMPEN_TEST_BACKEND ?? 'http://127.0.0.1:8787';
const names = ['Anna', 'Ben', 'Clara', 'Diego', 'Eva', 'Finn'];
/** The host decides when to move on, so tests never race a timer. */
const MANUAL: PompenSettings = { ...DEFAULT_POMPEN_SETTINGS, revealSeconds: 0 };
type Session = { gameId: string; playerId: string; playerToken: string; role: 'HOST' | 'PLAYER'; hostToken?: string };
type Client = { context: BrowserContext; page: Page; session: Session };

async function view(api: APIRequestContext, s: Session): Promise<PompenView> {
  const r = await api.get(`${backend}/api/game/${s.gameId}/state?token=${s.playerToken}`);
  expect(r.status()).toBe(200);
  return r.json();
}
async function act(api: APIRequestContext, s: Session, type: string, payload: Record<string, unknown> = {}) {
  const v = await view(api, s);
  const r = await api.post(`${backend}/api/game/${s.gameId}/action`, {
    headers: { Authorization: `Bearer ${s.playerToken}` },
    data: { id: crypto.randomUUID(), type, payload, generation: v.generation, round: v.round, turn: v.turn },
  });
  expect(r.status(), await r.text()).toBe(200);
}
async function create(api: APIRequestContext, count = 3, settings = MANUAL, crew = names) {
  const r = await api.post(`${backend}/api/game/create`, { data: { gameType: 'pompen-of-verzuipen', hostNickname: crew[0], settings } });
  expect(r.status(), await r.text()).toBe(200);
  const host = { ...await r.json(), role: 'HOST' } as Session, sessions = [host];
  rooms.push(host);
  for (let i = 1; i < count; i++) {
    const j = await api.post(`${backend}/api/game/${host.gameId}/join`, { data: { nickname: crew[i] } });
    expect(j.status()).toBe(200);
    sessions.push({ ...await j.json(), gameId: host.gameId, role: 'PLAYER' });
  }
  return sessions;
}

const rooms: Session[] = [];
test.afterEach(async ({ request }) => {
  for (const host of rooms.splice(0))
    if ((await view(request, host)).phase !== 'COMPLETED') await act(request, host, 'end');
});

const problems: string[] = [];
function watch(page: Page, who: string) {
  page.on('pageerror', e => problems.push(`${who}: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error') problems.push(`${who}: ${m.text()}`); });
}
test.beforeEach(() => { problems.length = 0; });
test.afterEach(() => { expect(problems).toEqual([]); });

async function open(browser: Browser, session: Session, width = 390, height = 844): Promise<Client> {
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: true, isMobile: width < 700 });
  const page = await context.newPage();
  watch(page, session.playerId);
  await page.goto('/');
  await page.evaluate(s => localStorage.setItem(`party-session-${s.gameId}`, JSON.stringify(s)), session);
  await page.goto(`/g/${session.gameId}`);
  await expect(page.locator('.pv-game')).toBeVisible();
  return { context, page, session };
}
const close = (clients: Client[]) => Promise.all(clients.map(c => c.context.close()));
const phase = (page: Page, value: string) => expect(page.locator('.pv-game')).toHaveAttribute('data-phase', value);
async function noOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'horizontal overflow').toBe(true);
}
const active = (v: PompenView) => v.players.filter(p => !p.waiting && !p.drowned && !p.chosen && !p.auto);

/** Plays one step through the API; returns the phase it acted on. */
async function step(api: APIRequestContext, sessions: Session[]) {
  const v = await view(api, sessions[0]);
  if (v.phase === 'PLAY') {
    for (const p of active(v)) {
      const session = sessions.find(s => s.playerId === p.playerId)!;
      const hand = (await view(api, session)).yourHand;
      await act(api, session, 'choose', { card: hand[0] });
    }
  } else if (v.phase === 'REVEAL') await act(api, sessions[0], 'continue');
  else if (v.phase === 'ROUND_END') await act(api, sessions[0], 'next-round');
  return v.phase;
}
async function until(api: APIRequestContext, sessions: Session[], target: PompenView['phase']) {
  for (let i = 0; i < 400; i++) {
    if ((await view(api, sessions[0])).phase === target) return;
    await step(api, sessions);
  }
  throw new Error(`Never reached ${target}`);
}

async function tapCard(page: Page) {
  await page.locator('.pv-pick:not([disabled])').first().click();
  await page.locator('.pv-play').click();
}

test('from the home page, three players join by link and play a whole game by tapping, then play again', async ({ page, browser, request }, info) => {
  test.setTimeout(360_000);
  await page.setViewportSize({ width: 390, height: 844 });
  watch(page, 'host');
  await page.goto('/');
  await page.screenshot({ animations: 'disabled', path: info.outputPath('home.png') });
  await page.getByRole('link', { name: /Pompen of verzuipen/ }).click();
  await expect(page.getByRole('heading', { name: 'Pompen of verzuipen' })).toBeVisible();
  await noOverflow(page);
  await page.screenshot({ animations: 'disabled', path: info.outputPath('game-home.png'), fullPage: true });
  await page.getByLabel('Your nickname').fill('Anna');
  await page.getByRole('button', { name: 'Start a new boat' }).click();
  await expect(page.getByRole('heading', { name: 'Gathering the crew' })).toBeVisible();
  const host = await page.evaluate(() => JSON.parse(localStorage.getItem('top10-top10-session')!)) as Session;
  rooms.push(host);
  await expect(page.getByRole('button', { name: 'Need 2 more' })).toBeDisabled();

  const contexts: BrowserContext[] = [], pages = [page], sessions = [host];
  try {
    for (const nickname of ['Ben', 'Clara']) {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
      contexts.push(context);
      const guest = await context.newPage();
      watch(guest, nickname);
      await guest.goto(`/g/${host.gameId}`);
      await guest.getByLabel('Your nickname').fill(nickname);
      await guest.getByRole('button', { name: 'Join the crew' }).click();
      await expect(guest.locator('.pv-roster')).toContainText(nickname);
      pages.push(guest);
      sessions.push(await guest.evaluate(() => JSON.parse(localStorage.getItem('top10-top10-session')!)) as Session);
    }
    await expect(page.locator('.pv-roster li')).toHaveCount(3);
    await page.getByRole('button', { name: 'Invite / QR code' }).click();
    await expect(page.getByAltText('Join link QR code')).toBeVisible();
    await page.getByRole('button', { name: 'Close invite panel' }).click();
    await page.getByText('Game settings', { exact: true }).click();
    await page.getByLabel('Flipped cards stay up').selectOption('0');
    await expect.poll(async () => (await view(request, host)).settings.revealSeconds).toBe(0);
    await page.screenshot({ animations: 'disabled', path: info.outputPath('lobby-host.png'), fullPage: true });
    await pages[1].screenshot({ animations: 'disabled', path: info.outputPath('lobby-guest.png'), fullPage: true });
    await page.getByRole('button', { name: 'Deal the cards' }).click();
    for (const p of pages) await expect(p.locator('.pv-pick')).toHaveCount(12);
    await page.screenshot({ animations: 'disabled', path: info.outputPath('first-turn.png') });

    const seen = new Set<string>();
    for (let i = 0; i < 200; i++) {
      const v = await view(request, host);
      if (v.phase === 'COMPLETED') break;
      if (v.phase === 'PLAY') {
        for (const p of active(v)) {
          const index = sessions.findIndex(s => s.playerId === p.playerId);
          await tapCard(pages[index]);
          await expect.poll(async () => {
            const now = await view(request, host);
            return now.phase !== 'PLAY' || now.players.find(x => x.playerId === p.playerId)!.chosen;
          }).toBe(true);
        }
      } else if (v.phase === 'REVEAL') {
        for (const p of pages) await expect(p.locator('.pv-reveal ol li').first()).toBeVisible();
        if (!seen.has('REVEAL')) {
          seen.add('REVEAL');
          await noOverflow(page);
          await page.screenshot({ animations: 'disabled', path: info.outputPath('reveal.png'), fullPage: true });
        }
        await page.getByRole('button', { name: 'Continue' }).click();
        await expect.poll(async () => (await view(request, host)).phase).not.toBe('REVEAL');
      } else {
        for (const p of pages) await expect(p.getByRole('heading', { name: 'Round complete' })).toBeVisible();
        if (!seen.has('ROUND_END')) {
          seen.add('ROUND_END');
          await page.screenshot({ animations: 'disabled', path: info.outputPath('round-end.png'), fullPage: true });
        }
        await page.getByRole('button', { name: 'Next round' }).click();
        await expect.poll(async () => (await view(request, host)).phase).toBe('PLAY');
      }
    }
    const final = await view(request, host);
    expect(final.phase).toBe('COMPLETED');
    expect(final.results).toHaveLength(3);
    for (const p of pages) {
      await expect(p.getByRole('heading', { name: /wins!|share the win!/ })).toBeVisible();
      await expect(p.getByLabel('Final scoreboard').locator('li')).toHaveCount(3);
      await noOverflow(p);
    }
    await page.screenshot({ animations: 'disabled', path: info.outputPath('final.png'), fullPage: true });
    await page.getByRole('button', { name: 'Play again' }).click();
    for (const p of pages) await expect(p.locator('.pv-pick')).toHaveCount(12);
    const again = await view(request, host);
    expect(again.generation).toBe(final.generation + 1);
    expect(again.players.every(p => p.total === 0)).toBe(true);
  } finally {
    for (const context of contexts) await context.close();
  }
});

for (const count of [4, 5, 6]) {
  test(`${count} players: simultaneous taps, private hands and a full game stay in step`, async ({ browser, request }, info) => {
    test.setTimeout(240_000);
    const sessions = await create(request, count);
    const clients = await Promise.all(sessions.map(s => open(browser, s)));
    try {
      await clients[0].page.getByRole('button', { name: 'Deal the cards' }).click();
      const size = count === 6 ? 10 : 12;
      for (const c of clients) {
        await expect(c.page.locator('.pv-pick')).toHaveCount(size);
        await expect(c.page.locator('.pv-crew li')).toHaveCount(count);
        const shown = await c.page.locator('.pv-pick strong').allTextContents();
        expect(shown.map(Number)).toEqual((await view(request, c.session)).yourHand);
      }
      await clients[1].page.screenshot({ animations: 'disabled', path: info.outputPath(`hand-${count}.png`) });
      await Promise.all(clients.map(c => tapCard(c.page)));
      for (const c of clients) {
        await phase(c.page, 'REVEAL');
        await expect(c.page.locator('.pv-reveal ol li')).toHaveCount(count);
      }
      await clients[0].page.screenshot({ animations: 'disabled', path: info.outputPath(`reveal-${count}.png`), fullPage: true });
      await until(request, sessions, 'COMPLETED');
      const final = await view(request, sessions[0]);
      expect(final.results).toHaveLength(count);
      for (const c of clients) {
        await expect(c.page.getByLabel('Final scoreboard').locator('li')).toHaveCount(count);
        await noOverflow(c.page);
      }
      const headings = await Promise.all(clients.map(c => c.page.getByLabel('Final scoreboard').locator('h2').textContent()));
      expect(new Set(headings).size).toBe(1);
    } finally { await close(clients); }
  });
}

test('refreshing in every phase keeps the seat, the hand and the secret pick', async ({ browser, request }, info) => {
  const sessions = await create(request);
  const clients = await Promise.all(sessions.map(s => open(browser, s)));
  const [host, ben] = clients;
  try {
    await ben.page.reload();
    await expect(ben.page.locator('.pv-roster')).toContainText('Ben');
    await host.page.getByRole('button', { name: 'Deal the cards' }).click();
    await expect(ben.page.locator('.pv-pick')).toHaveCount(12);
    await tapCard(ben.page);
    await expect(ben.page.locator('.pv-prompt')).toContainText('You played');
    const before = await view(request, ben.session);
    await ben.page.reload();
    await expect(ben.page.locator('.pv-pick.is-played')).toHaveCount(1);
    await expect(ben.page.locator('.pv-pick')).toHaveCount(12);
    expect((await view(request, ben.session)).yourChoice).toBe(before.yourChoice);
    // Changing your mind before the flip.
    await ben.page.locator('.pv-pick:not(.is-played)').first().click();
    await expect(ben.page.locator('.pv-prompt')).toContainText('Swap your');
    await ben.page.locator('.pv-play').click();
    await expect.poll(async () => (await view(request, ben.session)).yourChoice).not.toBe(before.yourChoice);

    await step(request, sessions);
    for (const c of [host, ben]) {
      await c.page.reload();
      await phase(c.page, 'REVEAL');
      await expect(c.page.locator('.pv-reveal ol li')).toHaveCount(3);
    }
    await until(request, sessions, 'ROUND_END');
    for (const c of [host, ben]) {
      await c.page.reload();
      await expect(c.page.getByRole('heading', { name: 'Round complete' })).toBeVisible();
    }
    await expect(host.page.getByRole('button', { name: 'Next round' })).toBeVisible();
    await host.page.getByRole('button', { name: 'Next round' }).click();

    await host.page.getByText('Host controls', { exact: true }).click();
    await host.page.getByRole('button', { name: 'Pause game' }).click();
    await ben.page.reload();
    await expect(ben.page.getByText('Paused by the host')).toBeVisible();
    await expect(ben.page.locator('.pv-pick').first()).toBeDisabled();
    await ben.page.screenshot({ animations: 'disabled', path: info.outputPath('paused.png') });
    await host.page.getByRole('button', { name: 'Resume game' }).click();
    await expect(ben.page.locator('.pv-pick').first()).toBeEnabled();

    await until(request, sessions, 'COMPLETED');
    for (const c of clients) {
      await c.page.reload();
      await expect(c.page.getByLabel('Final scoreboard')).toBeVisible();
    }
  } finally { await close(clients); }
});

test('a lost connection recovers, and a missing player or host does not strand the table', async ({ browser, request }, info) => {
  test.setTimeout(180_000); // the reconnect back-off alone can take half a minute
  const sessions = await create(request);
  const host = await open(browser, sessions[0]), clara = await open(browser, sessions[2]);
  // Ben's socket can be cut and held down from the test.
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  let blocked = false, cut = () => {};
  await page.routeWebSocket(/\/ws\?/, socket => {
    if (blocked) { void socket.close(); return; }
    const server = socket.connectToServer();
    cut = () => { void socket.close(); void server.close(); };
  });
  await page.goto('/');
  await page.evaluate(s => localStorage.setItem(`party-session-${s.gameId}`, JSON.stringify(s)), sessions[1]);
  await page.goto(`/g/${sessions[1].gameId}`);
  const benOnline = async () => (await view(request, sessions[0])).players[1].connected;
  const clients: Client[] = [host, clara];
  try {
    await act(request, sessions[0], 'start');
    await expect(page.locator('.pv-pick')).toHaveCount(12);
    await expect.poll(benOnline).toBe(true);

    blocked = true; cut();
    await expect(page.getByText(/Reconnecting|Your game is saved/)).toBeVisible();
    await page.screenshot({ animations: 'disabled', path: info.outputPath('reconnecting.png') });
    await expect.poll(benOnline).toBe(false);
    await expect(host.page.locator('.pv-unstick')).toContainText('Ben is offline.');
    blocked = false;
    await expect.poll(benOnline, { timeout: 45_000 }).toBe(true);
    await expect(host.page.locator('.pv-unstick')).toHaveCount(0);
    await expect(page.getByText(/Reconnecting/)).toHaveCount(0);

    // Ben's phone goes away for good: the host plays one card for Ben.
    blocked = true; cut();
    await context.close();
    await expect(host.page.locator('.pv-unstick')).toContainText('Ben is offline.');
    await host.page.screenshot({ animations: 'disabled', path: info.outputPath('unstick.png') });
    await tapCard(host.page);
    await tapCard(clara.page);
    await host.page.getByRole('button', { name: 'Play for Ben' }).click();
    await host.page.getByRole('button', { name: 'Yes, play a random card' }).click();
    await phase(clara.page, 'REVEAL');
    await expect(clara.page.locator('.pv-reveal')).toContainText('random card');

    const ben = await open(browser, sessions[1]);
    clients.push(ben);
    await expect.poll(async () => (await view(request, sessions[0])).players[1].auto).toBe(false);
    await host.page.getByRole('button', { name: 'Continue' }).click();
    await expect(ben.page.locator('.pv-pick')).toHaveCount(11);

    // Now the host's phone goes away.
    await host.context.close();
    await expect(clara.page.getByText('The host is away. You can keep the game moving.')).toBeVisible();
    await tapCard(ben.page);
    await tapCard(clara.page);
    await clara.page.getByRole('button', { name: 'Play for Anna' }).click();
    await clara.page.getByRole('button', { name: 'Yes, play a random card' }).click();
    await phase(clara.page, 'REVEAL');
    await clara.page.getByRole('button', { name: 'Continue' }).click();
    await phase(ben.page, 'PLAY');

    const back = await open(browser, sessions[0]);
    clients.push(back);
    await expect(back.page.getByText('Host controls', { exact: true })).toBeVisible();
    await expect(back.page.locator('.pv-pick')).toHaveCount(10);
    await expect(clara.page.getByText('The host is away. You can keep the game moving.')).toHaveCount(0);
  } finally { await close(clients.filter(c => c !== host)); }
});

test('two rooms run side by side, and a latecomer waits for the next game', async ({ browser, request }, info) => {
  const first = await create(request), second = await create(request, 3, MANUAL, ['Gijs', 'Hanna', 'Ivo']);
  expect(first[0].gameId).not.toBe(second[0].gameId);
  const one = await open(browser, first[1]), two = await open(browser, second[1]), host = await open(browser, first[0]);
  const context = await browser.newContext({ viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true });
  try {
    await Promise.all([act(request, first[0], 'start'), act(request, second[0], 'start')]);
    await Promise.all([tapCard(one.page), tapCard(two.page)]);
    await until(request, first, 'REVEAL');
    await phase(one.page, 'REVEAL');
    await phase(two.page, 'PLAY');
    await expect(one.page.locator('.pv-crew')).toContainText('Anna');
    await expect(one.page.locator('.pv-crew')).not.toContainText('Gijs');
    await expect(two.page.locator('.pv-crew')).not.toContainText('Anna');
    expect((await view(request, second[0])).turn).toBe(1);
    const stolen = await request.get(`${backend}/api/game/${second[0].gameId}/state?token=${first[0].playerToken}`);
    expect(stolen.status()).toBe(401);

    const late = await context.newPage();
    watch(late, 'late');
    await late.goto(`/g/${first[0].gameId}`);
    await late.getByLabel('Your nickname').fill('Dirk');
    await late.getByRole('button', { name: 'Join the crew' }).click();
    await expect(late.getByText('You are aboard for the next game.')).toBeVisible();
    await expect(late.locator('.pv-pick')).toHaveCount(0);
    await expect(late.locator('.pv-crew li')).toHaveCount(3);
    await late.screenshot({ animations: 'disabled', path: info.outputPath('latecomer.png'), fullPage: true });
    await host.page.getByText('Host controls', { exact: true }).click();
    await host.page.getByRole('button', { name: 'Restart game' }).click();
    await host.page.getByRole('button', { name: 'Yes, do it' }).click();
    await expect(late.locator('.pv-pick')).toHaveCount(12);
    await expect(late.locator('.pv-crew li')).toHaveCount(4);
    expect((await view(request, second[0])).generation).toBe(1);
  } finally { await context.close(); await close([one, two, host]); }
});

for (const [width, height] of [[1280, 720], [1920, 1080]]) {
  test(`shared screen ${width}x${height}: QR lobby, turns and results fit without private cards`, async ({ browser, request }, info) => {
    test.setTimeout(180_000);
    const sessions = await create(request, 2);
    const host = await open(browser, sessions[0]);
    const context = await browser.newContext({ viewport: { width, height } });
    const tv = await context.newPage();
    watch(tv, 'tv');
    const fits = async (name: string) => {
      await noOverflow(tv);
      expect(await tv.evaluate(() => document.documentElement.scrollHeight - innerHeight), `${name} must not need scrolling`).toBeLessThanOrEqual(1);
      await tv.screenshot({ animations: 'disabled', path: info.outputPath(`tv-${name}.png`) });
    };
    try {
      await host.page.getByText('Host controls', { exact: true }).click();
      const link = await host.page.getByRole('link', { name: /Open TV display/ }).getAttribute('href');
      await tv.goto(link!);
      await expect(tv.getByRole('heading', { name: 'Climb aboard' })).toBeVisible();
      await expect(tv.getByAltText('Join link QR code')).toBeVisible();
      for (const nickname of names.slice(2)) {
        const j = await request.post(`${backend}/api/game/${sessions[0].gameId}/join`, { data: { nickname } });
        sessions.push({ ...await j.json(), gameId: sessions[0].gameId, role: 'PLAYER' });
      }
      await expect(tv.locator('.pv-roster li')).toHaveCount(6);
      await fits('lobby');
      await act(request, sessions[0], 'start');
      await phase(tv, 'PLAY');
      await expect(tv.locator('.pv-crew li')).toHaveCount(6);
      await expect(tv.locator('.pv-pick')).toHaveCount(0);
      await fits('play');
      await step(request, sessions);
      await phase(tv, 'REVEAL');
      await fits('reveal');
      await tv.reload();
      await phase(tv, 'REVEAL');
      await until(request, sessions, 'ROUND_END');
      await expect(tv.getByRole('heading', { name: 'Round complete' })).toBeVisible();
      await expect(tv.locator('.pv-scores li')).toHaveCount(6);
      await noOverflow(tv);
      await tv.screenshot({ animations: 'disabled', path: info.outputPath('tv-round-end.png'), fullPage: true });
    } finally { await context.close(); await close([host]); }
  });
}

// Includes what is really visible inside a phone browser: toolbars leave much less than the screen size.
for (const [width, height] of [[320, 568], [360, 640], [390, 664], [360, 740], [375, 812], [390, 844], [412, 915], [768, 1024], [1280, 800]]) {
  for (const count of [3, 6]) {
    test(`${width}x${height}, ${count} players: every card and the play button are reachable`, async ({ browser, request }, info) => {
      const sessions = await create(request, count, MANUAL, ['Maximiliaan de Grote', ...names.slice(1)]);
      const client = await open(browser, sessions[1], width, height);
      try {
        // A wide face, as on Android and Linux, so a layout that only fits narrow fonts fails everywhere.
        await client.page.addStyleTag({ content: '.pv, .pv * { font-family: Verdana, sans-serif !important; }' });
        await noOverflow(client.page);
        await act(request, sessions[0], 'start');
        await expect(client.page.locator('.pv-pick')).toHaveCount(count === 6 ? 10 : 12);
        await noOverflow(client.page);
        const inView = async (locator: ReturnType<Page['locator']>) => {
          const box = (await locator.boundingBox())!;
          expect(box.y).toBeGreaterThanOrEqual(0);
          expect(box.y + box.height).toBeLessThanOrEqual(height + 1);
          expect(box.x).toBeGreaterThanOrEqual(0);
          expect(box.x + box.width).toBeLessThanOrEqual(width + 1);
        };
        await inView(client.page.locator('.pv-hand'));
        const hand = (await client.page.locator('.pv-hand').boundingBox())!;
        for (const boat of await client.page.locator('.pv-crew li').all()) {
          const box = (await boat.boundingBox())!;
          if (height >= 640) expect(box.y + box.height, 'boat hidden behind the hand').toBeLessThanOrEqual(hand.y + 1);
        }
        for (const card of await client.page.locator('.pv-pick').all()) {
          const box = (await card.boundingBox())!;
          expect(box.width, 'touch width').toBeGreaterThanOrEqual(40);
          expect(box.height, 'touch height').toBeGreaterThanOrEqual(44);
        }
        await client.page.screenshot({ animations: 'disabled', path: info.outputPath('play.png') });
        await client.page.locator('.pv-pick').last().click();
        await inView(client.page.locator('.pv-play'));
        await client.page.locator('.pv-play').click();
        await step(request, sessions);
        await phase(client.page, 'REVEAL');
        await noOverflow(client.page);
        await client.page.screenshot({ animations: 'disabled', path: info.outputPath('reveal.png'), fullPage: true });
      } finally { await client.context.close(); }
    });
  }
}
