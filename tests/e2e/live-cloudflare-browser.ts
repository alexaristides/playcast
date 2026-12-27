import { chromium } from 'playwright-core';

async function main() {
  const browser = await chromium.launch({
    executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    headless: true,
  });
  const errors: string[] = [];

  try {
    const tvCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const tv = await tvCtx.newPage();
    tv.on('pageerror', (e) => errors.push('TV pageerror: ' + e.message));
    tv.on('console', (m) => {
      if (m.type() === 'error') errors.push('TV console: ' + m.text());
    });

    await tv.goto('https://fun.geniustechnologies.uk', { waitUntil: 'networkidle' });
    const code = (await tv.getByTestId('room-code').textContent())?.trim();
    await tv.waitForFunction(() => {
      const img = document.querySelector('img[alt*="Scan"]') as HTMLImageElement | null;
      return Boolean(img && img.complete && img.naturalWidth > 50);
    });
    console.log('LIVE CHROME TV ON CLOUDFLARE OK! Room:', code);

    const p1Ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const p2Ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const p1 = await p1Ctx.newPage();
    const p2 = await p2Ctx.newPage();

    for (const [lbl, pg] of [['P1', p1], ['P2', p2]] as const) {
      pg.on('pageerror', (e) => errors.push(lbl + ' pageerror: ' + e.message));
      pg.on('console', (m) => {
        if (m.type() === 'error') errors.push(lbl + ' console: ' + m.text());
      });
    }

    // 1. Join P1 ALONE and verify live 1-Player Solo Practice Baseball (with Coach pitching!) on fun.geniustechnologies.uk!
    await p1.goto(`https://fun.geniustechnologies.uk/play/${code}`, { waitUntil: 'networkidle' });
    await p1.getByTestId('player-name-input').fill('Alex');
    await p1.getByTestId('join-submit-btn').click();
    await tv.getByText('Solo Practice Ready!').waitFor({ state: 'visible', timeout: 10000 });

    await p1.getByTestId('phone-practice-tab').click();
    await p1.getByTestId('phone-practice-homerun').click();
    await tv.getByTestId('practice-hud-badge').waitFor({ state: 'visible', timeout: 10000 });
    await tv.getByTestId('restart-practice-btn').waitFor({ state: 'visible', timeout: 6000 });
    await tv.getByRole('button', { name: /Start now/ }).click().catch(() => {});
    await tv.waitForTimeout(1600);
    await tv.screenshot({ path: 'test-artifacts/live-cf-tv-solo-baseball.png' });
    await tv.locator('button[title="Exit to Lobby"]').first().click();
    await tv.getByText('Players (1/8)').waitFor({ state: 'visible', timeout: 8000 });
    console.log('LIVE CLOUDFLARE 1-PLAYER SOLO PRACTICE BASEBALL OK!');

    // 1b. Verify Solo Practice Trivia touch pick works immediately on live Cloudflare!
    await p1.getByTestId('phone-practice-trivia').click();
    await tv.getByRole('button', { name: /Start now/ }).click().catch(() => {});
    await p1.getByTestId('trivia-choice-1').waitFor({ state: 'visible', timeout: 10000 });
    await p1.getByTestId('trivia-choice-1').tap().catch(() => p1.getByTestId('trivia-choice-1').click());
    await p1.getByText('LOCKED').waitFor({ state: 'visible', timeout: 5000 });
    await tv.locator('button[title="Exit to Lobby"]').first().click();
    await tv.getByText('Players (1/8)').waitFor({ state: 'visible', timeout: 8000 });
    console.log('LIVE CLOUDFLARE SOLO PRACTICE TRIVIA TOUCH PICK OK!');

    // 2. Join P2 and verify 1-at-a-time 2-player Bowling live!
    await p2.goto(`https://fun.geniustechnologies.uk/play/${code}`, { waitUntil: 'networkidle' });
    await p2.getByTestId('player-name-input').fill('Santa');
    await p2.getByTestId('join-submit-btn').click();

    await tv.getByText('Players (2/8)').waitFor({ state: 'visible', timeout: 10000 });
    await tv.screenshot({ path: 'test-artifacts/live-cf-tv-lobby.png' });

    await tv.getByText('10-Pin Bowling').click();
    await tv.getByRole('button', { name: /Start now/ }).click().catch(() => {});
    // P1 is active bowler; P2 waits in bowling spectator lounge!
    await p1
      .locator('[data-testid="bowling-motion-grip"], [data-testid="bowling-swipe-pad"]')
      .first()
      .waitFor({ state: 'visible', timeout: 10000 });
    await p2.getByTestId('bowling-spectator-card').waitFor({ state: 'visible', timeout: 10000 });
    await tv.waitForTimeout(300);
    await tv.screenshot({ path: 'test-artifacts/live-cf-tv-bowling.png' });
    await p1.screenshot({ path: 'test-artifacts/live-cf-phone-bowling.png' });
    await p2.screenshot({ path: 'test-artifacts/live-cf-phone-bowling-spectator.png' });

    console.log('LIVE CHROME CLOUDFLARE TV + SOLO PRACTICE BASEBALL + 1-AT-A-TIME BOWLING OK! Errors:', errors.length);
    if (errors.length > 0) throw new Error(errors.join('\n'));
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
