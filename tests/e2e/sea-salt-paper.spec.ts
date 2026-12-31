import {
  test,
  expect,
  type APIRequestContext,
  type Browser,
  type Page,
} from '@playwright/test';
import {
  seaPairs,
  scoreSeaCards,
  type SeaView,
} from '../../shared/seaSaltPaper';
const backend = process.env.SEA_TEST_BACKEND ?? 'http://127.0.0.1:8787';
type Session = {
  gameId: string;
  playerId: string;
  playerToken: string;
  role: 'HOST' | 'PLAYER';
  hostToken?: string;
};
async function view(api: APIRequestContext, p: Session): Promise<SeaView> {
  const r = await api.get(
    `${backend}/api/game/${p.gameId}/state?token=${p.playerToken}`,
  );
  expect(r.status(), await r.text()).toBe(200);
  return r.json();
}
async function act(
  api: APIRequestContext,
  p: Session,
  type: string,
  payload: Record<string, unknown> = {},
) {
  const s = await view(api, p);
  const r = await api.post(`${backend}/api/game/${p.gameId}/action`, {
    headers: { Authorization: `Bearer ${p.playerToken}` },
    data: {
      id: crypto.randomUUID(),
      type,
      payload,
      generation: s.generation,
      revision: s.revision,
      round: s.round,
    },
  });
  expect(r.status(), await r.text()).toBe(200);
}
async function create(api: APIRequestContext, n = 2) {
  const r = await api.post(`${backend}/api/game/create`, {
    data: {
      gameType: 'sea-salt-paper',
      hostNickname: 'Anna',
      settings: { fixedRounds: 1, autoNext: false },
    },
  });
  expect(r.status(), await r.text()).toBe(200);
  const host = { ...(await r.json()), role: 'HOST' } as Session,
    sessions = [host];
  for (const nickname of ['Ben', 'Clara', 'Diego'].slice(0, n - 1)) {
    const j = await api.post(`${backend}/api/game/${host.gameId}/join`, {
      data: { nickname },
    });
    expect(j.status()).toBe(200);
    sessions.push({ ...(await j.json()), gameId: host.gameId, role: 'PLAYER' });
  }
  await act(api, host, 'settings', {
    settings: {
      fixedRounds: 1,
      autoNext: false,
      startingPlayer: host.playerId,
    },
  });
  return sessions;
}
async function open(browser: Browser, p: Session, width = 390, height = 844) {
  const context = await browser.newContext({ viewport: { width, height } });
  await context.addInitScript(
    (p) => localStorage.setItem(`party-session-${p.gameId}`, JSON.stringify(p)),
    p,
  );
  const page = await context.newPage();
  await page.goto(`/g/${p.gameId}`);
  await expect(page.locator('.sea-lobby')).toBeVisible();
  return { context, page };
}
async function noOverflow(page: Page) {
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  ).toBe(true);
}
async function finish(
  api: APIRequestContext,
  sessions: Session[],
  declaration = 'stop',
) {
  for (let i = 0; i < 650; i++) {
    const base = await view(api, sessions[0]);
    if (base.phase === 'COMPLETED') return base;
    if (base.phase === 'RESULTS') {
      await act(api, sessions[0], 'next-round');
      continue;
    }
    const p = sessions.find((p) => p.playerId === base.turn)!;
    expect(p).toBeTruthy();
    const s = await view(api, p),
      own = s.players.find((v) => v.playerId === p.playerId)!;
    if (s.paused) {
      await act(api, p, 'resume');
      continue;
    }
    if (s.step === 'acquire') {
      const pile = s.discards.findIndex((p) => p.count > 0);
      if (s.lastChance && pile >= 0) await act(api, p, 'take', { pile });
      else await act(api, p, 'draw');
    } else if (s.step === 'draw-choice') {
      const candidates = [...s.drawn!].sort(
        (a, b) =>
          scoreSeaCards([...own.hand!, b, ...own.played]).total -
          scoreSeaCards([...own.hand!, a, ...own.played]).total,
      );
      await act(api, p, 'keep', { cardId: candidates[0].id });
    } else if (s.step === 'discard')
      await act(api, p, 'discard', {
        pile:
          s.discards.findIndex((p) => !p.count) >= 0
            ? s.discards.findIndex((p) => !p.count)
            : i % 2,
      });
    else if (s.step === 'crab-pile')
      await act(api, p, 'crab-pile', {
        pile: s.discards.findIndex((p) => p.count > 0),
      });
    else if (s.step === 'crab-card')
      await act(api, p, 'crab-card', { cardId: s.crabCards![0].id });
    else if (s.step === 'steal')
      await act(api, p, 'steal', {
        playerId: s.players.find(
          (v) => v.playerId !== p.playerId && v.handCount && !v.protected,
        )!.playerId,
      });
    else if (own.score!.total >= 7 && !s.lastChance)
      await act(api, p, declaration);
    else {
      const pairs = seaPairs(own.hand!);
      if (pairs.length)
        await act(api, p, 'duo', { cardIds: pairs[0].map((c) => c.id) });
      else await act(api, p, 'end-turn');
    }
  }
  throw new Error('Game did not finish');
}

test('homepage, invitation QR, independent joining, German rules, lobby management and mobile layout', async ({
  page,
  browser,
  request,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('link', { name: /Sea Salt & Paper/ }).click();
  await expect(page.getByRole('heading', { name: /Sea Salt/ })).toBeVisible();
  await noOverflow(page);
  await page.screenshot({
    path: 'test-results/sea-home-phone.png',
    fullPage: true,
  });
  await page.getByLabel('Your nickname', { exact: true }).fill('Anna');
  await page.getByRole('button', { name: /Create lobby/ }).click();
  await expect(page.getByRole('button', { name: /Start game/ })).toBeVisible();
  const host = (await page.evaluate(() =>
      JSON.parse(localStorage.getItem('top10-top10-session')!),
    )) as Session,
    context = await browser.newContext();
  try {
    await page.getByRole('button', { name: 'Invite players / QR' }).click();
    await expect(page.getByAltText('Join link QR code')).toBeVisible();
    await page.getByRole('button', { name: 'Close invite panel' }).click();
    const guest = await context.newPage();
    await guest.goto(`/g/${host.gameId}`);
    await guest.getByLabel('Your nickname', { exact: true }).fill('Ben');
    await guest
      .getByRole('button', { name: 'Join lobby', exact: true })
      .click();
    await expect(page.locator('.sea-lobby-players')).toContainText('Ben');
    await page
      .getByLabel('Fixed rounds (0 = unlimited)', { exact: true })
      .fill('1');
    await page.getByRole('button', { name: 'Apply settings' }).click();
    await expect
      .poll(async () => (await view(request, host)).settings.fixedRounds)
      .toBe(1);
    await page.getByLabel('Language / Sprache').selectOption('de');
    await expect(
      page.getByRole('button', { name: /Spiel starten/ }),
    ).toBeVisible();
    await page
      .getByText('Spielregeln & Kartenübersicht', { exact: true })
      .click();
    await expect(
      page.getByRole('heading', { name: 'Deckfarben' }),
    ).toBeVisible();
    await expect(page.locator('.sea-reference>article')).toHaveCount(14);
    await noOverflow(page);
    await page.getByLabel('Language / Sprache').selectOption('en');
    await page
      .getByText('How to play & card reference', { exact: true })
      .click();
    await page.getByRole('button', { name: /Start game/ }).click();
    await expect(page.locator('.sea-piles')).toBeVisible();
    await expect(guest.locator('.sea-piles')).toBeVisible();
    await noOverflow(page);
  } finally {
    await act(request, host, 'end');
    await context.close();
  }
});

test('two phones: private drawing, exact choice, refresh recovery, public display and complete victory', async ({
  browser,
  request,
}) => {
  const sessions = await create(request),
    clients = await Promise.all(sessions.map((p) => open(browser, p))),
    errors: string[] = [];
  clients.forEach((c) => c.page.on('pageerror', (e) => errors.push(e.message)));
  let tv: Awaited<ReturnType<Browser['newContext']>> | undefined;
  try {
    const page = clients[0].page,
      other = clients[1].page;
    await page.getByRole('button', { name: /Start game/ }).click();
    await page.getByRole('button', { name: 'Draw two', exact: true }).click();
    await expect(page.locator('.sea-choices .sea-choice')).toHaveCount(2);
    await expect(other.locator('.sea-choices .sea-choice')).toHaveCount(0);
    const pending = (await view(request, sessions[0])).drawn;
    await page.reload();
    await expect(page.locator('.sea-choices .sea-choice')).toHaveCount(2);
    expect((await view(request, sessions[0])).drawn).toEqual(pending);
    if ((await view(request, sessions[0])).paused)
      await page
        .getByRole('button', { name: 'Resume', exact: true })
        .first()
        .click();
    await page.locator('.sea-choice').first().click();
    await expect(page.locator('.sea-discard-choice')).toBeVisible();
    await page
      .getByRole('button', { name: 'Discard left', exact: true })
      .click();
    await expect(page.locator('.sea-hand-card')).toHaveCount(1);
    await page
      .getByRole('button', { name: /Inspect card:/ })
      .last()
      .click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.getByRole('button', { name: 'Close', exact: true }).click();
    await page.getByLabel('Sort hand').selectOption('colour');
    await page.getByText('Score breakdown', { exact: false }).click();
    await noOverflow(page);
    await page.screenshot({
      path: 'test-results/sea-table-phone.png',
      fullPage: true,
    });
    const hostView = await view(request, sessions[0]);
    tv = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const display = await tv.newPage();
    await display.goto(hostView.displayUrl!);
    await expect(display.locator('.sea-display')).toBeVisible();
    await expect(display.locator('.sea-hand-dock')).toHaveCount(0);
    await expect(display.locator('.sea-choices')).toHaveCount(0);
    await display.screenshot({
      path: 'test-results/sea-public-desktop.png',
      fullPage: true,
    });
    const result = await finish(request, sessions);
    expect(result.winners.length).toBeGreaterThan(0);
    await expect(page.locator('.sea-results')).toBeVisible();
    await expect(other.locator('.sea-results')).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Play again', exact: true }),
    ).toBeVisible();
    await noOverflow(page);
    expect(errors).toEqual([]);
    await page.screenshot({
      path: 'test-results/sea-results-phone.png',
      fullPage: true,
    });
    await page.getByRole('button', { name: 'Play again', exact: true }).click();
    await expect(page.locator('.sea-lobby-players>article')).toHaveCount(2);
  } finally {
    await act(request, sessions[0], 'end');
    await Promise.all(clients.map((c) => c.context.close()));
    await tv?.close();
  }
});

test('four-player LAST CHANCE game completes over real sockets; admission and desktop/tablet layouts', async ({
  browser,
  request,
}) => {
  const sessions = await create(request, 4);
  await act(request, sessions[0], 'settings', {
    settings: {
      target: 1,
      fixedRounds: 0,
      autoNext: false,
      startingPlayer: sessions[0].playerId,
    },
  });
  const clients = await Promise.all(
    sessions.map((p, i) =>
      open(
        browser,
        p,
        i === 0 ? 1440 : i === 1 ? 768 : 360,
        i === 0 ? 900 : 1024,
      ),
    ),
  );
  try {
    const fifth = await request.post(
      `${backend}/api/game/${sessions[0].gameId}/join`,
      { data: { nickname: 'Fifth' } },
    );
    expect(fifth.status()).toBe(409);
    await clients[0].page.getByRole('button', { name: /Start game/ }).click();
    for (const c of clients)
      await expect(c.page.locator('.sea-seats>article')).toHaveCount(4);
    const result = await finish(request, sessions, 'last-chance');
    expect(result.result?.reason).toBe('last-chance');
    expect(result.players.every((p) => p.protected)).toBe(true);
    for (const c of clients) {
      await expect(c.page.locator('.sea-results')).toBeVisible();
      await noOverflow(c.page);
    }
    await clients[0].page.screenshot({
      path: 'test-results/sea-last-chance-desktop.png',
      fullPage: true,
    });
  } finally {
    await act(request, sessions[0], 'end');
    await Promise.all(clients.map((c) => c.context.close()));
  }
});
