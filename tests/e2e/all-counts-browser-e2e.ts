import fs from 'node:fs';
import path from 'node:path';
import { chromium, type BrowserContext, type Page } from 'playwright-core';
import { GAMES } from '../../shared/games.js';
import type { GameId } from '../../shared/types.js';
import { createPlaycastServer } from '../../server/index.js';

const ARTIFACT_DIR = path.resolve(process.cwd(), 'test-artifacts');
fs.mkdirSync(ARTIFACT_DIR, { recursive: true });

function findBrowserExecutable(): string {
  const candidates = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  ];
  const found = candidates.find((p) => fs.existsSync(p));
  if (!found) throw new Error('No Chrome/Edge browser found');
  return found;
}

async function fireQuickMotion(page: Page) {
  await page.evaluate(async () => {
    const tilt = new Event('deviceorientation') as unknown as Record<string, unknown>;
    tilt.alpha = 0;
    tilt.beta = 45;
    tilt.gamma = 14;
    window.dispatchEvent(tilt as unknown as Event);

    for (let f = 0; f < 6; f++) {
      const env = Math.sin(((f + 1) / 6) * Math.PI);
      const ev = new Event('devicemotion') as unknown as Record<string, unknown>;
      ev.acceleration = { x: 16 * env, y: 20 * env, z: 8 * env };
      ev.rotationRate = { alpha: -260 * env, beta: 280 * env, gamma: 140 * env };
      window.dispatchEvent(ev as unknown as Event);
      await new Promise((r) => setTimeout(r, 14));
    }
  });
}

async function holdAndQuickMotion(page: Page, testId: string) {
  const loc = page.getByTestId(testId);
  await loc.waitFor({ state: 'visible', timeout: 5000 });
  const box = await loc.boundingBox();
  if (box) {
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
  }
  await fireQuickMotion(page);
  if (box) await page.mouse.up();
}

async function exerciseForCount(gameId: GameId, phones: Page[]) {
  const active = phones.slice(0, Math.min(phones.length, 3));
  switch (gameId) {
    case 'bowling':
      await Promise.all(active.map((p) => holdAndQuickMotion(p, 'bowling-motion-grip')));
      break;
    case 'tennis':
      await phones[0].getByTestId('tennis-motion-racket').waitFor({ state: 'visible', timeout: 5000 });
      await Promise.all(active.map((p) => fireQuickMotion(p)));
      break;
    case 'golf':
      await Promise.all(active.map((p) => holdAndQuickMotion(p, 'golf-motion-club')));
      break;
    case 'homerun':
    case 'tugofwar':
    case 'reflex':
      await phones[0].getByTestId('motion-hero-surface').waitFor({ state: 'visible', timeout: 5000 });
      await Promise.all(active.map((p) => fireQuickMotion(p)));
      break;
    case 'fishing':
      await phones[0].getByTestId('fishing-motion-rod').waitFor({ state: 'visible', timeout: 5000 });
      await Promise.all(active.map((p) => fireQuickMotion(p)));
      break;
    case 'sleigh':
    case 'kart':
    case 'chimney':
      await phones[0].getByTestId('wii-wheel-surface').waitFor({ state: 'visible', timeout: 5000 });
      await Promise.all(active.map((p) => fireQuickMotion(p)));
      break;
    case 'archery':
    case 'bumper':
    case 'coinrush':
    case 'hotpotato':
    case 'floorlava':
    case 'snowball':
    case 'giftstack':
      await Promise.all(active.map((p) => p.getByTestId('primary-action-btn').click()));
      break;
    case 'rhythm':
      await Promise.all(active.map((p, idx) => p.getByTestId(`rhythm-pad-${idx % 3}`).click()));
      break;
    case 'memory':
      await phones[0].getByTestId('memory-pad-0').waitFor({ state: 'visible', timeout: 5000 });
      break;
    case 'trivia':
      await Promise.all(active.map((p, idx) => p.getByTestId(`trivia-choice-${idx % 4}`).click()));
      break;
    case 'cookie':
      await phones[0].getByTestId('cookie-shape-0').click();
      await phones[0].getByTestId('cookie-frosting-1').click();
      await phones[0].getByTestId('cookie-topping-2').click();
      await phones[0].getByTestId('primary-action-btn').click();
      break;
  }
}

async function run() {
  const server = createPlaycastServer({
    port: 0,
    quiet: true,
    introDuration: 0.15,
    gameDuration: 6.0,
  });
  const started = await server.start();
  const baseUrl = `http://127.0.0.1:${started.port}`;

  const browser = await chromium.launch({
    executablePath: findBrowserExecutable(),
    headless: true,
    args: ['--no-sandbox', '--disable-gpu-sandbox'],
  });

  const errors: string[] = [];
  const contexts: BrowserContext[] = [];
  const attachListeners = (label: string, page: Page) => {
    page.on('pageerror', (err) => errors.push(`[${label} pageerror] ${err.message}`));
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const txt = msg.text();
        if (txt.includes('ERR_SOCKET_NOT_CONNECTED')) return;
        errors.push(`[${label} console.error] ${txt}`);
      }
    });
  };

  try {
    const tvCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    contexts.push(tvCtx);
    const tvPage = await tvCtx.newPage();
    attachListeners('TV', tvPage);

    await tvPage.goto(baseUrl, { waitUntil: 'networkidle' });
    const roomCode = (await tvPage.getByTestId('room-code').textContent())?.trim() || '';
    console.log(`📺 Multi-Count Chrome Sweep booted — Room ${roomCode}`);

    const names = ['Mom', 'Dad', 'Leo', 'Maya', 'Grandpa', 'Chloe', 'Sam', 'Zoe'];
    const phones: Page[] = [];

    const addPhone = async (idx: number) => {
      const pCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
      contexts.push(pCtx);
      const pPage = await pCtx.newPage();
      attachListeners(`Phone-${idx + 1}`, pPage);
      await pPage.goto(`${baseUrl}/play/${roomCode}`, { waitUntil: 'networkidle' });
      await pPage.getByTestId('player-name-input').fill(names[idx]);
      const pickers = pPage.locator('form button[type="button"]');
      if ((await pickers.count()) >= 26) {
        await pickers.nth(idx % 10).click();
        await pickers.nth(10 + (idx % 7)).click();
        await pickers.nth(18 + (idx % 8)).click();
      }
      await pPage.getByTestId('join-submit-btn').click();
      await pPage.getByText("You're In!").waitFor({ state: 'visible', timeout: 8000 });
      phones.push(pPage);
    };

    // Start with 1st player, then sweep counts 2, 3, 4, 5, 6, 7, 8!
    await addPhone(0);

    let totalPlayed = 0;
    for (let count = 2; count <= 8; count++) {
      await addPhone(count - 1);
      await tvPage.getByText(`Players (${count}/8)`).waitFor({ state: 'visible', timeout: 8000 });
      await tvPage.getByRole('button', { name: /All \d+ Games Library/ }).click();

      for (let i = 0; i < GAMES.length; i++) {
        const g = GAMES[i];
        await tvPage.getByTestId(`game-card-${g.id}`).click();
        await tvPage.waitForTimeout(320);

        await exerciseForCount(g.id, phones);
        await tvPage.waitForTimeout(90);

        const canvasOk = await tvPage.locator('canvas').last().isVisible();
        if (!canvasOk) throw new Error(`Canvas missing for ${g.id} at ${count} players`);

        // Capture odd player-count layout proofs (3p Bowling, 5p Tennis, 7p Tug-of-War & Cookie)
        if (
          (count === 3 && (g.id === 'bowling' || g.id === 'tennis')) ||
          (count === 5 && (g.id === 'tennis' || g.id === 'tugofwar')) ||
          (count === 7 && (g.id === 'tugofwar' || g.id === 'cookie'))
        ) {
          await tvPage.screenshot({ path: path.join(ARTIFACT_DIR, `odd-${count}p-tv-${g.id}.png`) });
        }

        await tvPage.locator('button[title="Exit to Lobby"]').click();
        await tvPage.getByText(`Players (${count}/8)`).waitFor({ state: 'visible', timeout: 6000 });
        if (i + 1 < GAMES.length) {
          await tvPage.getByRole('button', { name: /All \d+ Games Library/ }).click();
        }
        totalPlayed += 1;
      }

      console.log(`✅ Verified ALL 20 games live in Chrome with ${count} players! (Running total: ${totalPlayed}/140)`);
    }

    if (errors.length > 0) {
      throw new Error(`Console/Page errors during 2-8 player Chrome sweep:\n${errors.join('\n')}`);
    }

    console.log(`\n🎉🎉 COMPLETE 140/140 LIVE CHROME MATRIX PASSED (ALL 20 GAMES × 2, 3, 4, 5, 6, 7, 8 PLAYERS) WITH 0 ERRORS!`);
  } finally {
    for (const c of contexts) await c.close().catch(() => {});
    await browser.close();
    await server.stop();
  }
}

run().catch((err) => {
  console.error('❌ Multi-Count Browser E2E Failed:', err);
  process.exit(1);
});
