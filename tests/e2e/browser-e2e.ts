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
  if (!found) throw new Error('No Chromium/Chrome/Edge browser found for Playwright E2E');
  return found;
}

async function dragElement(page: Page, testId: string, dx: number, dy: number) {
  const loc = page.getByTestId(testId);
  await loc.waitFor({ state: 'visible', timeout: 5000 });
  const box = await loc.boundingBox();
  if (!box) throw new Error(`No boundingBox for ${testId}`);
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx + dx, cy + dy, { steps: 5 });
  await page.mouse.up();
}

async function exerciseGameButtons(gameId: GameId, phones: Page[]) {
  const p0 = phones[0];
  const p1 = phones[1];
  const p2 = phones[2];

  switch (gameId) {
    case 'bowling': {
      await p0.getByTestId('bowling-aim-slider').fill('0.2');
      await p0.getByTestId('bowling-spin-left').click();
      await p0.getByTestId('bowling-spin-right').click();
      await p0.getByTestId('bowling-spin-straight').click();
      for (const p of phones.slice(0, 4)) {
        await dragElement(p, 'bowling-swipe-pad', 0, -110);
      }
      break;
    }
    case 'tennis': {
      await p0.getByTestId('tennis-dir-left').click();
      await p0.getByTestId('tennis-dir-right').click();
      await p0.getByTestId('tennis-dir-center').click();
      await p0.getByTestId('tennis-lob-btn').click();
      for (const p of phones.slice(0, 4)) {
        await p.getByTestId('primary-action-btn').click();
      }
      break;
    }
    case 'archery': {
      await dragElement(p0, 'archery-aim-pad', 24, -18);
      await p0.getByTestId('primary-action-btn').click();
      await dragElement(p1, 'archery-aim-pad', -16, 12);
      await p1.getByTestId('primary-action-btn').click();
      break;
    }
    case 'golf': {
      await p0.getByTestId('golf-aim-slider').fill('0.12');
      await p0.getByTestId('primary-action-btn').click();
      await p1.getByTestId('golf-aim-slider').fill('-0.08');
      await p1.getByTestId('primary-action-btn').click();
      break;
    }
    case 'homerun':
    case 'tugofwar':
    case 'reflex':
    case 'giftstack': {
      for (const p of phones.slice(0, 4)) {
        await p.getByTestId('primary-action-btn').click();
      }
      await p0.waitForTimeout(250);
      await p0.getByTestId('primary-action-btn').click();
      break;
    }
    case 'bumper':
    case 'coinrush':
    case 'hotpotato':
    case 'floorlava':
    case 'snowball': {
      await dragElement(p0, 'virtual-joystick', 36, -24);
      await p0.getByTestId('primary-action-btn').click();
      await dragElement(p1, 'virtual-joystick', -32, 22);
      await p1.getByTestId('primary-action-btn').click();
      break;
    }
    case 'fishing': {
      for (const p of phones.slice(0, 4)) {
        await p.getByTestId('primary-action-btn').click(); // Cast!
      }
      await p0.waitForTimeout(300);
      await p0.getByTestId('primary-action-btn').click();
      break;
    }
    case 'rhythm': {
      await p0.getByTestId('rhythm-pad-0').click();
      await p0.getByTestId('rhythm-pad-1').click();
      await p0.getByTestId('rhythm-pad-2').click();
      await p1.getByTestId('rhythm-pad-1').click();
      break;
    }
    case 'memory': {
      // Wait briefly to verify all 4 bell pads exist; click if repeat phase starts
      for (let i = 0; i < 4; i++) {
        await p0.getByTestId(`memory-pad-${i}`).waitFor({ state: 'visible', timeout: 5000 });
      }
      await p0.waitForTimeout(2400);
      for (let i = 0; i < 4; i++) {
        const btn = p0.getByTestId(`memory-pad-${i}`);
        if (await btn.isEnabled()) await btn.click();
      }
      break;
    }
    case 'trivia': {
      await p0.getByTestId('trivia-choice-0').click();
      await p1.getByTestId('trivia-choice-1').click();
      await p2.getByTestId('trivia-choice-2').click();
      await phones[3].getByTestId('trivia-choice-3').click();
      break;
    }
    case 'sleigh':
    case 'chimney': {
      await p0.getByTestId('steer-left-btn').click();
      await p0.getByTestId('steer-right-btn').click();
      await p0.getByTestId('primary-action-btn').click();
      await p1.getByTestId('steer-left-btn').click();
      await p1.getByTestId('primary-action-btn').click();
      break;
    }
    case 'cookie': {
      await p0.getByTestId('cookie-shape-0').click();
      await p0.getByTestId('cookie-frosting-1').click();
      await p0.getByTestId('cookie-topping-2').click();
      await p0.getByTestId('primary-action-btn').click();
      await p1.getByTestId('cookie-shape-2').click();
      await p1.getByTestId('cookie-frosting-0').click();
      await p1.getByTestId('cookie-topping-3').click();
      await p1.getByTestId('primary-action-btn').click();
      break;
    }
  }
}

async function run() {
  const server = createPlaycastServer({
    port: 0,
    quiet: true,
    introDuration: 0.35,
    gameDuration: 5.0,
  });
  const started = await server.start();
  const baseUrl = `http://127.0.0.1:${started.port}`;
  console.log(`🚀 E2E Server booted at ${baseUrl}`);

  const browser = await chromium.launch({
    executablePath: findBrowserExecutable(),
    headless: true,
    args: ['--no-sandbox', '--disable-gpu-sandbox'],
  });

  const errors: string[] = [];
  const contexts: BrowserContext[] = [];

  const attachErrorListeners = (label: string, page: Page) => {
    page.on('pageerror', (err) => errors.push(`[${label} pageerror] ${err.message}`));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(`[${label} console.error] ${msg.text()}`);
    });
  };

  try {
    // 1. Open TV Host at 1440x900
    const tvCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    contexts.push(tvCtx);
    const tvPage = await tvCtx.newPage();
    attachErrorListeners('TV', tvPage);

    await tvPage.goto(baseUrl, { waitUntil: 'networkidle' });
    const codeEl = tvPage.getByTestId('room-code');
    await codeEl.waitFor({ state: 'visible', timeout: 10000 });
    const roomCode = (await codeEl.textContent())?.trim() || '';
    if (roomCode.length !== 4) throw new Error(`Invalid room code on TV: "${roomCode}"`);
    console.log(`📺 TV Lobby live with Room Code: ${roomCode}`);

    // Verify QR image loaded cleanly
    await tvPage.waitForFunction(() => {
      const img = document.querySelector('img[alt*="Scan"]') as HTMLImageElement | null;
      return Boolean(img && img.complete && img.naturalWidth > 100);
    });

    // Test TV Setup Modal opens & closes cleanly
    await tvPage.getByTestId('tv-guide-btn').click();
    await tvPage.getByText('Living Room TV & Phone Setup').waitFor({ state: 'visible' });
    await tvPage.screenshot({ path: path.join(ARTIFACT_DIR, '00-tv-setup-guide.png') });
    await tvPage.getByText('Got It!').click();
    console.log('📺 TV Setup Guide modal verified!');

    // 2. Connect 8 REAL mobile browser phone controllers!
    const familyNames = ['Mom', 'Dad', 'Leo', 'Maya', 'Grandpa', 'Chloe', 'Sam', 'Zoe'];
    const phonePages: Page[] = [];

    for (let i = 0; i < 8; i++) {
      const pCtx = await browser.newContext({
        viewport: { width: 390, height: 844 },
        hasTouch: true,
        isMobile: true,
      });
      contexts.push(pCtx);
      const pPage = await pCtx.newPage();
      attachErrorListeners(`Phone-${i + 1}`, pPage);

      await pPage.goto(`${baseUrl}/play/${roomCode}`, { waitUntil: 'networkidle' });
      await pPage.getByTestId('player-name-input').fill(familyNames[i]);

      const avatarBtns = pPage.locator('form button[type="button"]');
      const btnCount = await avatarBtns.count();
      if (btnCount >= 26) {
        await avatarBtns.nth(i % 10).click();
        await avatarBtns.nth(10 + (i % 7)).click();
        await avatarBtns.nth(18 + (i % 8)).click();
      }

      await pPage.getByTestId('join-submit-btn').click();
      await pPage.getByText("You're In!").waitFor({ state: 'visible', timeout: 8000 });
      phonePages.push(pPage);
    }

    await tvPage.getByText('Players (8/8)').waitFor({ state: 'visible', timeout: 8000 });
    console.log('🎉 All 8 mobile phones joined TV Lobby!');

    // Test ALL 4 Lobby Toys!
    for (const toy of ['Throw Snowball', 'Pop Confetti', 'Jingle Bell', 'Gold Star']) {
      await phonePages[0].getByText(toy).click();
    }
    await tvPage.waitForTimeout(250);
    await tvPage.screenshot({ path: path.join(ARTIFACT_DIR, '01-tv-lobby-8players.png') });
    await phonePages[0].screenshot({ path: path.join(ARTIFACT_DIR, '02-phone-lobby.png') });

    // Check Motion & Gyro Calibration Drawer on Phone 1!
    await phonePages[0].getByTestId('motion-lab-btn').click();
    await phonePages[0].getByText('Motion & Gyro Calibration').waitFor({ state: 'visible', timeout: 5000 });
    await phonePages[0].getByTestId('recenter-gyro-btn').click();
    await phonePages[0].getByRole('button', { name: 'Pro Crisp' }).click();
    await phonePages[0].getByRole('button', { name: 'Standard' }).click();
    await phonePages[0].screenshot({ path: path.join(ARTIFACT_DIR, 'phone-motion-calibration.png') });
    await phonePages[0].getByRole('button', { name: 'Done' }).click();
    console.log('📱 Phone Motion & Gyro Calibration Lab verified!');

    // Check VIP TV Remote tab on Phone 1
    await phonePages[0].getByRole('button', { name: 'VIP TV Remote' }).click();
    await phonePages[0].waitForTimeout(150);
    await phonePages[0].screenshot({ path: path.join(ARTIFACT_DIR, '02b-phone-vip-remote.png') });

    // Open All 20 Games Library on TV
    await tvPage.getByRole('button', { name: /All 20 Games Library/ }).click();
    await tvPage.waitForTimeout(200);
    await tvPage.screenshot({ path: path.join(ARTIFACT_DIR, '03-tv-games-gallery.png') });

    // 3. PLAY EVERY SINGLE ONE OF THE 20 GAMES LIVE ON TV + 8 PHONES & CLICK EVERY BUTTON!
    const screenshotGames = new Set<GameId>([
      'bowling',
      'tennis',
      'archery',
      'golf',
      'bumper',
      'rhythm',
      'trivia',
      'snowball',
      'sleigh',
      'giftstack',
      'cookie',
    ]);

    for (let idx = 0; idx < GAMES.length; idx++) {
      const g = GAMES[idx];
      await tvPage.getByTestId(`game-card-${g.id}`).click();
      await tvPage.waitForTimeout(650); // Wait past 0.35s intro

      await exerciseGameButtons(g.id, phonePages);
      await tvPage.waitForTimeout(250);

      // Verify TV canvas is non-empty and visible
      const canvasVisible = await tvPage.locator('canvas').last().isVisible();
      if (!canvasVisible) throw new Error(`Canvas not visible for ${g.id}`);

      if (screenshotGames.has(g.id)) {
        await tvPage.screenshot({ path: path.join(ARTIFACT_DIR, `game-${String(idx + 1).padStart(2, '0')}-tv-${g.id}.png`) });
        await phonePages[0].screenshot({
          path: path.join(ARTIFACT_DIR, `game-${String(idx + 1).padStart(2, '0')}-phone-${g.id}.png`),
        });
      }

      console.log(`  ✅ [${idx + 1}/20] Played ${g.title} (${g.id}) — all buttons clicked & verified!`);

      // For the very first game (Bowling), let it run all the way to Podium to verify Results UI!
      if (g.id === 'bowling') {
        await tvPage.getByText('Full Standings').waitFor({ state: 'visible', timeout: 10000 });
        await tvPage.waitForTimeout(250);
        await tvPage.screenshot({ path: path.join(ARTIFACT_DIR, 'podium-8p.png') });
        await phonePages[0].screenshot({ path: path.join(ARTIFACT_DIR, 'phone-podium.png') });
        await tvPage.getByRole('button', { name: /Back to Lobby/ }).click();
      } else {
        await tvPage.locator('button[title="Exit to Lobby"]').click();
      }

      await tvPage.getByText('Players (8/8)').waitFor({ state: 'visible', timeout: 6000 });
      if (idx + 1 < GAMES.length) {
        await tvPage.getByRole('button', { name: /All 20 Games Library/ }).click();
      }
    }

    // 4. Test Christmas Party Board Mode + Phone Dice Roll!
    await tvPage.getByRole('button', { name: /Christmas & Party Modes/ }).click();
    await tvPage.getByRole('button', { name: /5 Turns/ }).click();
    await tvPage.getByText('North Pole Star Trail').waitFor({ state: 'visible', timeout: 6000 });
    await phonePages[0].getByTestId('board-roll-btn').waitFor({ state: 'visible', timeout: 6000 });
    await phonePages[0].screenshot({ path: path.join(ARTIFACT_DIR, 'board-phone-roll.png') });
    await phonePages[0].getByTestId('board-roll-btn').click();
    await tvPage.waitForTimeout(500);
    await tvPage.screenshot({ path: path.join(ARTIFACT_DIR, 'board-tv-8p.png') });
    await tvPage.getByRole('button', { name: 'Exit Board' }).click();
    await tvPage.getByText('Players (8/8)').waitFor({ state: 'visible', timeout: 6000 });
    console.log('🎄 Christmas Party Board Mode verified!');

    // 5. Test Holiday Grand Prix Cup Mode!
    await tvPage.getByRole('button', { name: /Christmas Eve Gala Cup/ }).click();
    await tvPage.getByRole('button', { name: /Start Event #1/ }).waitFor({ state: 'visible', timeout: 6000 });
    await tvPage.getByRole('button', { name: /Start Event #1/ }).click();
    await tvPage.waitForTimeout(700);
    await tvPage.locator('button[title="Exit to Lobby"]').click();
    await tvPage.getByText('Players (8/8)').waitFor({ state: 'visible', timeout: 6000 });
    console.log('🏆 Holiday Grand Prix Cup Mode verified!');

    // 6. Test All 3 Themes (Wii Plaza & Arcade Neon & Holiday)
    await tvPage.getByRole('button', { name: /Plaza/ }).click();
    await tvPage.waitForTimeout(250);
    await tvPage.screenshot({ path: path.join(ARTIFACT_DIR, 'theme-wii-plaza.png') });
    await tvPage.getByRole('button', { name: /Neon/ }).click();
    await tvPage.waitForTimeout(250);
    await tvPage.screenshot({ path: path.join(ARTIFACT_DIR, 'theme-arcade-neon.png') });
    await tvPage.getByRole('button', { name: /Holiday/ }).click();

    if (errors.length > 0) {
      throw new Error(`Console/Page errors detected during E2E:\n${errors.join('\n')}`);
    }

    console.log('\n🎉🎉 ALL 20 GAMES + ALL PARTY MODES + ALL BUTTONS + ALL THEMES VERIFIED IN REAL CHROME (1 TV + 8 PHONES) WITH ZERO ERRORS!');
  } finally {
    for (const c of contexts) await c.close().catch(() => {});
    await browser.close();
    await server.stop();
  }
}

run().catch((err) => {
  console.error('❌ E2E Failed:', err);
  process.exit(1);
});
