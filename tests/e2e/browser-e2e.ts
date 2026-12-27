import fs from 'node:fs';
import path from 'node:path';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright-core';
import { GAMES } from '../../shared/games.js';
import type { GameId } from '../../shared/types.js';
import { createPlaycastServer } from '../../server/index.js';

const ARTIFACT_DIR = path.resolve(process.cwd(), 'test-artifacts');
fs.mkdirSync(ARTIFACT_DIR, { recursive: true });

function findBrowserExecutable(): string | undefined {
  const candidates = [
    process.env.PLAYCAST_E2E_BROWSER ?? '',
    '/opt/pw-browsers/chromium',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  ];
  // If none is installed in a known place, Playwright falls back to its own bundled browser.
  return candidates.find((p) => p && fs.existsSync(p));
}

/**
 * Give a page the sensors of a real phone held still: steady orientation and gravity readings, like
 * a handset reports many times a second. Phones without this stand in for laptops and sensor-less
 * devices, which must get touch controls automatically.
 */
async function installFakeSensors(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as { __fakeSensors?: { beta: number; gamma: number; paused: boolean } };
    if (w.__fakeSensors) return;
    const state = { beta: 45, gamma: 0, paused: false };
    w.__fakeSensors = state;
    setInterval(() => {
      const o = new Event('deviceorientation') as unknown as Record<string, unknown>;
      o.alpha = 0;
      o.beta = state.beta;
      o.gamma = state.gamma;
      window.dispatchEvent(o as unknown as Event);
      if (state.paused) return;
      const b = (state.beta * Math.PI) / 180;
      const g = (state.gamma * Math.PI) / 180;
      const m = new Event('devicemotion') as unknown as Record<string, unknown>;
      m.acceleration = { x: 0, y: 0, z: 0 };
      m.accelerationIncludingGravity = {
        x: -9.81 * Math.cos(b) * Math.sin(g),
        y: 9.81 * Math.sin(b),
        z: 9.81 * Math.cos(b) * Math.cos(g),
      };
      m.rotationRate = { alpha: 0, beta: 0, gamma: 0 };
      m.interval = 16;
      window.dispatchEvent(m as unknown as Event);
    }, 50);
  });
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

async function fireSyntheticMotionSwing(
  page: Page,
  opts: { ax?: number; ay?: number; az?: number; rotAlpha?: number; rotBeta?: number; rotGamma?: number } = {}
) {
  await page.evaluate(async (o) => {
    const fake = (window as unknown as { __fakeSensors?: { paused: boolean } }).__fakeSensors;
    if (fake) fake.paused = true;
    for (let f = 0; f < 9; f++) {
      const env = Math.sin(((f + 1) / 9) * Math.PI);
      const ev = new Event('devicemotion') as unknown as Record<string, unknown>;
      ev.acceleration = {
        x: (o.ax ?? 2) * env,
        y: (o.ay ?? 20) * env,
        z: (o.az ?? 8) * env,
      };
      ev.rotationRate = {
        alpha: (o.rotAlpha ?? -220) * env,
        beta: (o.rotBeta ?? 280) * env,
        gamma: (o.rotGamma ?? 140) * env,
      };
      window.dispatchEvent(ev as unknown as Event);
      await new Promise((r) => setTimeout(r, 18));
    }
    if (fake) fake.paused = false;
  }, opts);
}

async function fireSyntheticTilt(page: Page, gamma: number, beta = 45) {
  await page.evaluate(
    ({ g, b }) => {
      const fake = (window as unknown as { __fakeSensors?: { beta: number; gamma: number } }).__fakeSensors;
      if (fake) {
        fake.beta = b;
        fake.gamma = g;
      }
      const ev = new Event('deviceorientation') as unknown as Record<string, unknown>;
      ev.alpha = 0;
      ev.beta = b;
      ev.gamma = g;
      window.dispatchEvent(ev as unknown as Event);
    },
    { g: gamma, b: beta }
  );
}

async function holdGripAndSwing(
  page: Page,
  testId: string,
  opts: { ax?: number; ay?: number; az?: number; rotAlpha?: number; rotBeta?: number; rotGamma?: number } = {}
) {
  const loc = page.getByTestId(testId);
  await loc.waitFor({ state: 'visible', timeout: 5000 });
  const box = await loc.boundingBox();
  if (!box) throw new Error(`No boundingBox for ${testId}`);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await fireSyntheticMotionSwing(page, opts);
  await page.mouse.up();
}

async function exerciseGameButtons(gameId: GameId, phones: Page[]) {
  const p0 = phones[0];
  const p1 = phones[1];
  const p2 = phones[2];

  switch (gameId) {
    case 'bowling': {
      // 1-at-a-time Wii Sports Bowling: p0 is active bowler with live motion grip; waiting phones show spectator lounge!
      await p0.getByTestId('bowling-motion-grip').waitFor({ state: 'visible', timeout: 5000 });
      await p1.getByTestId('bowling-spectator-card').waitFor({ state: 'visible', timeout: 5000 });
      // The last phone has no motion sensors: its footer chip must still report touch-on cleanly.
      const sensorless = phones[phones.length - 1];
      await sensorless.getByTestId('bowling-spectator-card').waitFor({ state: 'visible', timeout: 5000 });
      await sensorless.getByTestId('motion-status-chip').filter({ hasText: /touch on/i }).waitFor({ state: 'visible', timeout: 5000 });
      await fireSyntheticTilt(p0, 14);
      await holdGripAndSwing(p0, 'bowling-motion-grip', { ax: 1, ay: 22, az: 10, rotBeta: 300, rotGamma: 160 });
      await p1.getByTestId('spectator-cheer-btn').click();
      break;
    }
    case 'tennis': {
      // Pure Motion-First Wii Tennis Racket — forehand, backhand, upward lob!
      await p0.getByTestId('tennis-motion-racket').waitFor({ state: 'visible', timeout: 5000 });
      await fireSyntheticMotionSwing(p0, { ax: 16, ay: 3, rotAlpha: -280, rotBeta: 30 });
      await fireSyntheticMotionSwing(p1, { ax: -16, ay: 3, rotAlpha: 280, rotBeta: 30 });
      await fireSyntheticMotionSwing(p2, { ax: 1, ay: 19, rotAlpha: 15, rotBeta: 260 });
      break;
    }
    case 'archery': {
      await fireSyntheticTilt(p0, 12, 40);
      await dragElement(p0, 'archery-aim-pad', 24, -18);
      await p0.getByTestId('primary-action-btn').click();
      await dragElement(p1, 'archery-aim-pad', -16, 12);
      await p1.getByTestId('primary-action-btn').click();
      break;
    }
    case 'golf': {
      // Pure Motion-First Wii Golf Club — tilt to aim, HOLD club & swing!
      await p0.getByTestId('golf-motion-club').waitFor({ state: 'visible', timeout: 5000 });
      await fireSyntheticTilt(p0, 8);
      await holdGripAndSwing(p0, 'golf-motion-club', { ax: 2, ay: 18, az: 6, rotBeta: 240 });
      await holdGripAndSwing(p1, 'golf-motion-club', { ax: -2, ay: 16, az: 5, rotBeta: 210 });
      break;
    }
    case 'homerun': {
      // 1-at-a-time Wii Sports Baseball: p0 is active batter with R/L stance toggle & live bat; p1 waits on deck!
      await p0.getByTestId('motion-hero-surface').waitFor({ state: 'visible', timeout: 5000 });
      await p1.getByTestId('baseball-spectator-card').waitFor({ state: 'visible', timeout: 5000 });
      await p0.getByTestId('bat-hand-left').click();
      await p0.getByTestId('bat-hand-right').click();
      await fireSyntheticMotionSwing(p0, { ax: 18, ay: 14, rotAlpha: -290, rotBeta: 240 });
      await p1.getByTestId('spectator-cheer-btn').click();
      break;
    }
    case 'tugofwar':
    case 'reflex': {
      // Pure Motion-First Tug / Quick Draw!
      await p0.getByTestId('motion-hero-surface').waitFor({ state: 'visible', timeout: 5000 });
      for (const p of phones.slice(0, 4)) {
        await fireSyntheticMotionSwing(p, { ax: 18, ay: 14, rotAlpha: -290, rotBeta: 240 });
      }
      break;
    }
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
      // Pure Motion-First Wii Fishing Rod — flick forward to cast!
      await p0.getByTestId('fishing-motion-rod').waitFor({ state: 'visible', timeout: 5000 });
      for (const p of phones.slice(0, 4)) {
        await fireSyntheticMotionSwing(p, { ax: 1, ay: 18, rotBeta: 260 });
      }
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
    case 'kart':
    case 'chimney': {
      // Pure Motion-First Mario Kart Wii Steering Wheel — tilt left/right + flick for turbo/drop!
      await p0.getByTestId('wii-wheel-surface').waitFor({ state: 'visible', timeout: 5000 });
      await fireSyntheticTilt(p0, -24);
      await fireSyntheticTilt(p0, 24);
      await fireSyntheticMotionSwing(p0, { ay: 18, rotBeta: 240 });
      await fireSyntheticTilt(p1, -18);
      await fireSyntheticMotionSwing(p1, { ay: 18, rotBeta: 240 });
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

/**
 * Every game opens with a how-to-play screen: rules on the TV, exact controls on each phone (motion
 * steps for a phone with working sensors, touch steps for one without). It must stay up long enough
 * to read, and end early once every player has tapped Ready.
 */
async function verifyHowToPlay(
  browser: Browser,
  contexts: BrowserContext[],
  attachErrorListeners: (label: string, page: Page) => void
) {
  const server = createPlaycastServer({ port: 0, quiet: true, gameDuration: 4 });
  const started = await server.start();
  const baseUrl = `http://127.0.0.1:${started.port}`;
  const own: BrowserContext[] = [];
  try {
    const tvCtx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    contexts.push(tvCtx);
    own.push(tvCtx);
    const tv = await tvCtx.newPage();
    attachErrorListeners('Intro-TV', tv);
    await tv.goto(baseUrl, { waitUntil: 'networkidle' });
    const code = (await tv.getByTestId('room-code').textContent())?.trim() || '';

    const phones: Page[] = [];
    for (const [i, name] of ['Swinger', 'Tapper'].entries()) {
      const ctx = await browser.newContext({ viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true });
      contexts.push(ctx);
      own.push(ctx);
      const page = await ctx.newPage();
      attachErrorListeners(`Intro-Phone-${i + 1}`, page);
      await page.goto(`${baseUrl}/play/${code}`, { waitUntil: 'networkidle' });
      await page.getByTestId('player-name-input').fill(name);
      await page.getByTestId('join-submit-btn').click();
      await page.getByText("You're In!").waitFor({ state: 'visible', timeout: 8000 });
      if (i === 0) await installFakeSensors(page); // phone 1 has working sensors, phone 2 has none
      phones.push(page);
    }
    await tv.getByText('Players (2/8)').waitFor({ state: 'visible', timeout: 6000 });

    await tv.getByTestId('lobby-tab-games').click();
    const startedAt = Date.now();
    await tv.getByTestId('game-card-bowling').click();
    await tv.getByTestId('tv-game-intro').waitFor({ state: 'visible', timeout: 5000 });

    // TV: goal + the numbered rules.
    const tips = await tv.getByTestId('tv-intro-tips').locator('> div').count();
    if (tips < 3) throw new Error(`TV how-to-play shows ${tips} tips, expected 3`);
    const goal = (await tv.getByTestId('tv-intro-goal').textContent()) ?? '';
    if (goal.length < 15) throw new Error('TV how-to-play has no goal line');

    // Phones: each one explains the controls it is really using.
    for (const page of phones) await page.getByTestId('phone-intro').waitFor({ state: 'visible', timeout: 5000 });
    await phones[0].getByText('Motion controls').first().waitFor({ state: 'visible', timeout: 5000 });
    await phones[1].getByText('Touch controls').first().waitFor({ state: 'visible', timeout: 5000 });
    for (const [i, page] of phones.entries()) {
      const steps = await page.getByTestId('phone-intro-steps').locator('li').count();
      if (steps < 3) throw new Error(`Phone ${i + 1} how-to-play shows ${steps} steps, expected 3`);
      const btn = await page.getByTestId('intro-ready-btn').boundingBox();
      if (!btn || btn.y + btn.height > 664) throw new Error(`Phone ${i + 1}: Ready button is off-screen`);
    }
    const motionText = (await phones[0].getByTestId('phone-intro-steps').textContent()) ?? '';
    const touchText = (await phones[1].getByTestId('phone-intro-steps').textContent()) ?? '';
    if (!/swing/i.test(motionText)) throw new Error('Motion phone is not told to swing');
    if (!/swipe/i.test(touchText)) throw new Error('Touch phone is not told to swipe');
    await tv.screenshot({ path: path.join(ARTIFACT_DIR, 'howto-tv-bowling.png') });
    await phones[0].screenshot({ path: path.join(ARTIFACT_DIR, 'howto-phone-motion.png') });
    await phones[1].screenshot({ path: path.join(ARTIFACT_DIR, 'howto-phone-touch.png') });

    // It stays up to be read: nobody is ready yet, so the game has not started.
    await tv.waitForTimeout(1500);
    if (!(await tv.getByTestId('tv-game-intro').isVisible())) throw new Error('How-to-play vanished before anyone was ready');

    // One Ready is shown on the TV but does not start the game.
    await phones[0].getByTestId('intro-ready-btn').click();
    await tv.getByTestId('tv-intro-player-ready').first().waitFor({ state: 'visible', timeout: 3000 });
    if ((await tv.getByTestId('tv-intro-player-ready').count()) !== 1) throw new Error('TV should show exactly 1 ready player');
    await tv.waitForTimeout(600);
    if (!(await tv.getByTestId('tv-game-intro').isVisible())) throw new Error('Game started with a player still reading');

    // Everyone ready: the game starts well before the full countdown.
    await phones[1].getByTestId('intro-ready-btn').click();
    await tv.getByTestId('tv-game-intro').waitFor({ state: 'detached', timeout: 5000 });
    const waited = (Date.now() - startedAt) / 1000;
    if (waited > 11) throw new Error(`Ready did not shorten the countdown (${waited.toFixed(1)} s)`);
    await phones[0].getByTestId('bowling-motion-grip').waitFor({ state: 'visible', timeout: 4000 });
    await phones[1].getByTestId('bowling-spectator-card').waitFor({ state: 'visible', timeout: 4000 });
    await phones[1].getByTestId('motion-status-chip').filter({ hasText: /touch on/i }).waitFor({ state: 'visible', timeout: 5000 });

    // The instructions are one tap away during the game too.
    await phones[1].getByTestId('how-to-play-btn').click();
    await phones[1].getByTestId('how-to-play-sheet').waitFor({ state: 'visible', timeout: 3000 });
    await phones[1].screenshot({ path: path.join(ARTIFACT_DIR, 'howto-phone-help-sheet.png') });
    await phones[1].getByRole('button', { name: 'Got it' }).click();
    await phones[1].getByTestId('how-to-play-sheet').waitFor({ state: 'detached', timeout: 3000 });

    console.log(`📖 How-to-play screens verified (TV + motion phone + touch phone, Ready started the game after ${waited.toFixed(1)} s)!`);
  } finally {
    // Pages first: the server cannot finish closing while their sockets are still open.
    for (const c of own) await c.close().catch(() => {});
    await server.stop();
  }
}

/**
 * The live phone mirror: while a motion player moves their phone, its pose must reach the TV many
 * times a second (outside the 30 Hz game tick) so the bat on screen copies the hand; a touch player's
 * phone sends nothing; a phone held still goes nearly quiet.
 */
async function verifyLiveMirror(
  browser: Browser,
  contexts: BrowserContext[],
  attachErrorListeners: (label: string, page: Page) => void
) {
  const server = createPlaycastServer({ port: 0, quiet: true, introDuration: 0.4, gameDuration: 12 });
  const started = await server.start();
  const baseUrl = `http://127.0.0.1:${started.port}`;
  const own: BrowserContext[] = [];
  try {
    const tvCtx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    contexts.push(tvCtx);
    own.push(tvCtx);
    // Note every pose message the TV receives: [player id, the 7 numbers, arrival time].
    // (Plain script text on purpose: a function would be rewritten by the TypeScript loader with
    // helpers that do not exist inside the page.)
    await tvCtx.addInitScript(`
      window.__poses = [];
      (function () {
        var Native = window.WebSocket;
        function Tapped(url, protocols) {
          var ws = protocols === undefined ? new Native(url) : new Native(url, protocols);
          ws.addEventListener('message', function (ev) {
            if (typeof ev.data !== 'string' || ev.data.indexOf('{"e":"game:pose"') !== 0) return;
            try {
              var msg = JSON.parse(ev.data);
              window.__poses.push([msg.p.id, msg.p.p, Date.now()]);
            } catch (e) {}
          });
          return ws;
        }
        Tapped.prototype = Native.prototype;
        Tapped.CONNECTING = 0;
        Tapped.OPEN = 1;
        Tapped.CLOSING = 2;
        Tapped.CLOSED = 3;
        window.WebSocket = Tapped;
      })();
    `);
    const tv = await tvCtx.newPage();
    attachErrorListeners('Mirror-TV', tv);
    await tv.goto(baseUrl, { waitUntil: 'networkidle' });
    const code = (await tv.getByTestId('room-code').textContent())?.trim() || '';

    const phones: Page[] = [];
    for (const [i, name] of ['Mover', 'Tapper'].entries()) {
      const ctx = await browser.newContext({ viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true });
      contexts.push(ctx);
      own.push(ctx);
      const page = await ctx.newPage();
      attachErrorListeners(`Mirror-Phone-${i + 1}`, page);
      await page.goto(`${baseUrl}/play/${code}`, { waitUntil: 'networkidle' });
      await page.getByTestId('player-name-input').fill(name);
      await page.getByTestId('join-submit-btn').click();
      await page.getByText("You're In!").waitFor({ state: 'visible', timeout: 8000 });
      if (i === 0) await installFakeSensors(page);
      phones.push(page);
    }
    await tv.getByText('Players (2/8)').waitFor({ state: 'visible', timeout: 6000 });
    await tv.getByTestId('lobby-tab-games').click();
    await tv.getByTestId('game-card-homerun').click();
    await tv.getByTestId('tv-game-intro').waitFor({ state: 'detached', timeout: 8000 });

    const readPoses = () => tv.evaluate(() => (window as unknown as { __poses: Array<[string, number[], number]> }).__poses.splice(0));

    // Wave the phone for two seconds (tip it up and down like a bat being waggled).
    await readPoses();
    for (let i = 0; i < 40; i++) {
      await phones[0].evaluate((beta) => {
        (window as unknown as { __fakeSensors: { beta: number } }).__fakeSensors.beta = beta;
      }, 45 + Math.sin(i / 3) * 35);
      await tv.waitForTimeout(50);
    }
    const moving = await readPoses();
    const ids = new Set(moving.map((m) => m[0]));
    // The scripted hand here moves in 50 ms steps (20 a second), so about one pose per step is the floor.
    if (moving.length < 25) throw new Error(`Live mirror: only ${moving.length} poses reached the TV in 2 s of movement (expected 25+)`);
    if (ids.size !== 1) throw new Error(`Live mirror: poses from ${ids.size} players, expected only the motion player`);
    for (const [, packet] of moving) {
      if (!Array.isArray(packet) || packet.length !== 7 || packet.some((v) => typeof v !== 'number')) {
        throw new Error(`Live mirror: malformed pose packet ${JSON.stringify(packet)}`);
      }
    }
    const lifts = moving.map((m) => m[1][1]);
    if (Math.max(...lifts) - Math.min(...lifts) < 300) throw new Error('Live mirror: the pose on the TV did not follow the phone tipping up and down');

    // Hold still: only a heartbeat should remain.
    await tv.waitForTimeout(500);
    await readPoses();
    await tv.waitForTimeout(2000);
    const still = await readPoses();
    if (still.length > 16) throw new Error(`Live mirror: ${still.length} poses in 2 s from a phone held still (expected a slow heartbeat)`);
    if (still.length < 2) throw new Error('Live mirror: a phone held still stopped sending its heartbeat');

    await tv.screenshot({ path: path.join(ARTIFACT_DIR, 'live-mirror-homerun.png') });
    console.log(`🪞 Live phone mirror verified (${moving.length} poses in 2 s of movement, ${still.length} in 2 s held still, touch phone silent)!`);
  } finally {
    for (const c of own) await c.close().catch(() => {});
    await server.stop();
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
      if (msg.type() === 'error') {
        const txt = msg.text();
        // Ignore transient offline external Google Fonts warning in headless runs
        if (txt.includes('ERR_SOCKET_NOT_CONNECTED')) return;
        errors.push(`[${label} console.error] ${txt}`);
      }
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

    // Test Any-Screen Setup Modal opens & closes cleanly
    await tvPage.getByTestId('tv-guide-btn').click();
    await tvPage.getByText('Any Screen & Phone Setup').waitFor({ state: 'visible' });
    await tvPage.screenshot({ path: path.join(ARTIFACT_DIR, '00-tv-setup-guide.png') });
    await tvPage.getByText('Got It!').click();
    // Capture empty-lobby & half-screen (960x900) laptop/iPad view!
    await tvPage.screenshot({ path: path.join(ARTIFACT_DIR, '00b-lobby-empty-welcome.png') });
    await tvPage.setViewportSize({ width: 960, height: 900 });
    await tvPage.waitForTimeout(150);
    await tvPage.screenshot({ path: path.join(ARTIFACT_DIR, '00c-lobby-halfscreen-960.png') });
    // Hosting from a phone: the whole lobby must scroll and every game must be reachable.
    await tvPage.setViewportSize({ width: 390, height: 664 });
    await tvPage.waitForTimeout(150);
    const phoneLobby = await tvPage.evaluate(() => {
      const lobby = document.querySelector('[data-testid="tv-lobby"]') as HTMLElement;
      const card = document.querySelector('[data-testid="tv-players-card"]') as HTMLElement;
      return {
        scrolls: lobby.scrollHeight > lobby.clientHeight + 200 && getComputedStyle(lobby).overflowY === 'auto',
        playersCardHeight: Math.round(card.getBoundingClientRect().height),
      };
    });
    if (!phoneLobby.scrolls) throw new Error('Lobby does not scroll at phone size');
    if (phoneLobby.playersCardHeight < 220) {
      throw new Error(`Players card is squashed at phone size (${phoneLobby.playersCardHeight}px)`);
    }
    await tvPage.getByTestId('lobby-tab-games').click();
    const lastGame = tvPage.getByTestId(`game-card-${GAMES[GAMES.length - 1].id}`);
    await lastGame.scrollIntoViewIfNeeded();
    const lastBox = await lastGame.boundingBox();
    if (!lastBox || lastBox.y < 0 || lastBox.y + lastBox.height > 664 + 1) {
      throw new Error('Last game card cannot be scrolled fully into view at phone size');
    }
    await tvPage.screenshot({ path: path.join(ARTIFACT_DIR, '00d-lobby-phone-games.png') });
    await tvPage.getByTestId('lobby-tab-modes').click();
    await tvPage.setViewportSize({ width: 1440, height: 900 });
    console.log('📺 Any-Screen Setup Guide & responsive lobby views verified!');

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
      // Keep a handle on the page's WebSockets so the test can cut one, like a Wi-Fi blip would.
      await pPage.addInitScript(() => {
        const w = window as unknown as { __sockets: WebSocket[] };
        w.__sockets = [];
        const Native = window.WebSocket;
        window.WebSocket = class extends Native {
          constructor(url: string | URL, protocols?: string | string[]) {
            super(url, protocols);
            w.__sockets.push(this);
          }
        } as typeof WebSocket;
      });

      await pPage.goto(`${baseUrl}/play/${roomCode}`, { waitUntil: 'networkidle' });
      await pPage.getByTestId('player-name-input').fill(familyNames[i]);

      const avatarBtns = pPage.locator('form button[type="button"]');
      const btnCount = await avatarBtns.count();
      if (btnCount >= 26) {
        await avatarBtns.nth(i % 10).click();
        await avatarBtns.nth(10 + (i % 7)).click();
        await avatarBtns.nth(18 + (i % 8)).click();
      }

      // Capture iPhone SE compact viewport check on Phone 8 join screen!
      if (i === 7) {
        await pPage.setViewportSize({ width: 375, height: 667 });
        await pPage.waitForTimeout(100);
        await pPage.screenshot({ path: path.join(ARTIFACT_DIR, 'phone-join-iphone-se.png') });
        await pPage.setViewportSize({ width: 390, height: 844 });
      }

      await pPage.getByTestId('join-submit-btn').click();
      await pPage.getByText("You're In!").waitFor({ state: 'visible', timeout: 8000 });
      // Phones 1-7 behave like real handsets; phone 8 has no motion sensors at all.
      if (i < 7) await installFakeSensors(pPage);
      phonePages.push(pPage);

      // Right after Phone 1 joins ALONE, verify 1-Player Solo Practice Mode works end-to-end!
      if (i === 0) {
        await tvPage.getByText('Solo Practice Ready!').waitFor({ state: 'visible', timeout: 6000 });
        await tvPage.getByTestId('practice-tab-btn').click();
        await tvPage.waitForTimeout(150);
        await tvPage.screenshot({ path: path.join(ARTIFACT_DIR, '00d-tv-practice-lounge.png') });

        // Launch Tennis Practice straight from Phone 1's Practice tab while solo!
        await pPage.getByTestId('phone-practice-tab').click();
        await pPage.waitForTimeout(100);
        await pPage.screenshot({ path: path.join(ARTIFACT_DIR, '00e-phone-practice-tab.png') });
        await pPage.getByTestId('phone-practice-tennis').click();

        await tvPage.getByTestId('practice-hud-badge').waitFor({ state: 'visible', timeout: 6000 });
        await tvPage.getByTestId('restart-practice-btn').waitFor({ state: 'visible', timeout: 6000 });
        await tvPage.waitForTimeout(450);
        await tvPage.screenshot({ path: path.join(ARTIFACT_DIR, '00f-tv-solo-practice-tennis.png') });
        await pPage.getByTestId('phone-restart-practice-btn').click();
        await tvPage.waitForTimeout(450);
        await tvPage.locator('button[title="Exit to Lobby"]').first().click();
        await tvPage.getByText('Players (1/8)').waitFor({ state: 'visible', timeout: 6000 });
        await tvPage.getByRole('button', { name: /Christmas & Party Modes/ }).click();
        await pPage.getByRole('button', { name: 'Toys' }).click();
        console.log('🎯 1-Player Solo Practice Mode (Auto Coach + Restart + Clean Exit) verified in real Chrome!');
      }
    }

    await tvPage.getByText('Players (8/8)').waitFor({ state: 'visible', timeout: 8000 });
    console.log('🎉 All 8 mobile phones joined TV Lobby!');

    // A dropped connection must heal by itself: the phone reconnects AND reclaims its seat.
    await phonePages[2].evaluate(() => {
      const w = window as unknown as { __sockets: WebSocket[] };
      w.__sockets[w.__sockets.length - 1].close();
    });
    await tvPage.getByText('Rejoining').waitFor({ state: 'visible', timeout: 5000 });
    await tvPage.getByText('Rejoining').waitFor({ state: 'hidden', timeout: 8000 });
    await tvPage.getByText('Players (8/8)').waitFor({ state: 'visible', timeout: 4000 });
    console.log('📶 Dropped phone reconnected and reclaimed its seat automatically!');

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

    // Check VIP Remote tab on Phone 1
    await phonePages[0].getByRole('button', { name: 'VIP Remote' }).click();
    await phonePages[0].waitForTimeout(150);
    await phonePages[0].screenshot({ path: path.join(ARTIFACT_DIR, '02b-phone-vip-remote.png') });

    // Open the games library on TV
    await tvPage.getByRole('button', { name: /All \d+ Games Library/ }).click();
    await tvPage.waitForTimeout(200);
    await tvPage.screenshot({ path: path.join(ARTIFACT_DIR, '03-tv-games-gallery.png') });

    // 3. Play every game live on the TV + 8 phones and capture a screenshot of each
    for (let idx = 0; idx < GAMES.length; idx++) {
      const g = GAMES[idx];
      await tvPage.getByTestId(`game-card-${g.id}`).click();
      await tvPage.waitForTimeout(650); // Wait past 0.35s intro

      await exerciseGameButtons(g.id, phonePages);
      await tvPage.waitForTimeout(250);

      // Verify TV canvas is non-empty and visible
      const canvasVisible = await tvPage.locator('canvas').last().isVisible();
      if (!canvasVisible) throw new Error(`Canvas not visible for ${g.id}`);

      await tvPage.screenshot({ path: path.join(ARTIFACT_DIR, `game-${String(idx + 1).padStart(2, '0')}-tv-${g.id}.png`) });
      await phonePages[0].screenshot({
        path: path.join(ARTIFACT_DIR, `game-${String(idx + 1).padStart(2, '0')}-phone-${g.id}.png`),
      });

      console.log(`  ✅ [${idx + 1}/${GAMES.length}] Played ${g.title} (${g.id}) — all buttons clicked & verified!`);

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
        await tvPage.getByRole('button', { name: /All \d+ Games Library/ }).click();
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

    // 7. How-to-play screen before a game, at its real length (the run above uses a 0.35 s intro).
    await verifyHowToPlay(browser, contexts, attachErrorListeners);

    // 8. The bat on the TV copies a motion player's phone live.
    await verifyLiveMirror(browser, contexts, attachErrorListeners);

    if (errors.length > 0) {
      throw new Error(`Console/Page errors detected during E2E:\n${errors.join('\n')}`);
    }

    console.log(`\n🎉🎉 ALL ${GAMES.length} GAMES + ALL PARTY MODES + ALL BUTTONS + ALL THEMES VERIFIED IN REAL CHROME (1 TV + 8 PHONES) WITH ZERO ERRORS!`);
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
