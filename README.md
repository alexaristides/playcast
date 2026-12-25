# 🎄 PLAYCAST — Living Room TV Party Console

A web-based Nintendo × Apple × Google living-room party game console for **2 to 8 players**, where **the TV is the screen and everyone's smartphones are the controllers** — zero app downloads required!

---

## ✨ Features

- **Instant TV QR Code Join**: Open PLAYCAST on any TV, laptop-to-TV HDMI, AirPlay, Chromecast, or Smart TV browser. Friends & family scan the TV QR code with their iPhone or Android camera and play immediately!
- **Phones as Custom Nintendo-Style Controllers**:
  - Bespoke touch controller UI tailored to every single game (Bowling Swipe Lane + Hook Spin, Tennis Racket Swing + Cross-Court Aim, Archery Aim Trackpad + Bowstring, Golf Sweet-Spot Power Meter, Virtual Analog Joystick + Action Pads, 3-Lane Rhythm Pads, 4-Bell Simon Pads, 4-Choice Quiz Pad, Sleigh Steering + Turbo, Gingerbread Bakery Kitchen, and Board Dice Roller!).
  - **Wii-Style Motion Sensors** (`DeviceMotionEvent` & `DeviceOrientationEvent`) with instant zero-friction touch fallback.
  - **Live Motion Mirror**: in the motion games the bat, racket, golf club, bowling hand and more on the TV copy the player's phone in real time. The phone streams its pose (up to 60 times a second while it moves), the server passes it straight to the TV outside the game tick, and the TV predicts and smooths it at the screen's frame rate.
  - **No Calibration Screen**: the phone always knows which way is down from gravity. Which way the TV is, it takes from the Ready tap ("point your phone at the TV"), and every bowl and every fishing cast quietly re-aligns it, because those swings go at the screen. The Zero button re-centres it at any time.
  - **Fair Timing on Any TV**: each phone and TV measures its own connection delay, and the timing games (tennis, baseball, rhythm, tug of war) judge a swing against the game as that player saw it, so a swing that looks right on a slow living-room TV counts.
  - **How-to-Play Before Every Game**: the TV and each phone show the goal and the controls that phone is really using (motion or touch), with a Ready button. The game starts when everyone is ready, or after 12 seconds.
  - **Haptics + Visual Hit Impulses** + Screen Wake Lock + Seamless Wi-Fi Reconnect Tokens.
  - **Player 1 VIP Couch Remote**: Start modes, switch games, add AI bots, and navigate podiums right from the couch!
- **4 Party Modes (All 2–8 Players)**:
  1. **🎄 North Pole Star Trail (Christmas Party Board)** — Mario Party-style 24-tile board with dice rolls, Mystery Gifts, shortcuts, blizzards, Grinch coin swaps, end-of-turn minigames, Golden Christmas Stars, and 3 Holiday Bonus Star Awards!
  2. **🏆 Holiday Grand Prix Cups** — 4 curated 5-game championship tournaments with 1.5× Finale Points.
  3. **🎲 Party Shuffle Roulette** — Endless non-repeating game roulette with running family scoreboard.
  4. **🎮 Quick Play (All 21 Games)** — Jump straight into any game with a 3-second visual control intro.
- **3 Live Themes**: `🎄 Christmas Wonderland`, `☀️ Wii Plaza Classic`, and `🌌 Arcade Neon`.
- **Procedural Nintendo-Inspired Web Audio** + Screen Shake, Impact Particles, and Podium Confetti.

---

## 🎮 All 21 Games (All 2–8 Players)

| Category | # | Game | Phone Controller |
|---|---|---|---|
| **🏆 Wii Sports Classics** | 1 | **10-Pin Bowling** | Lane Position Slider + Curve Hook + Swipe/Swing Up |
| | 2 | **Court Smash Tennis** | Cross-Court Aim + Timing Swing / Motion Swing + Lob |
| | 3 | **Alpine Archery** | Touch Aim Crosshair + Hold & Release Bowstring |
| | 4 | **Island Pin Golf** | Aim Angle + Oscillating Sweet-Spot Power Swing |
| | 5 | **Home Run Derby** | Timing Bat Swing / Motion Bat Swing |
| **🎉 Party Chaos Arenas** | 6 | **Ice Bumper Bash** | Analog Joystick + Dash Bump |
| | 7 | **Gold Rush Dash** | Analog Joystick + Speed Boost |
| | 8 | **Ticking Gift Bomb** | Analog Joystick + Tag Lunge |
| | 9 | **Musical Ice Floes** | Analog Joystick + Shove |
| | 10 | **Rocket Tug-of-War** | Rhythm-Synced Surge Pull / Phone Shake |
| **⚡ Quick Skill & Trivia** | 11 | **Frostbite Fishing** | Context Cast / Yank / Tension Reel |
| | 12 | **Jingle Beat Jam** | 3-Lane Arcade Beat Pads |
| | 13 | **Quick Draw Showdown** | Lightning Reaction Trigger / Phone Flick |
| | 14 | **Simon's Toy Factory** | 4-Color Musical Bell Pads |
| | 15 | **Festive Quiz Blitz** | 4-Choice Family Trivia Pad |
| **🎄 Christmas Specials** | 16 | **Snowball Showdown** | Analog Joystick + Snowball Throw |
| | 17 | **Reindeer Sleigh Drift** | Left/Right Steer (or Tilt) + Turbo Boost |
| | 18 | **Sky-High Gift Tower** | Precision Timing Drop Slam |
| | 19 | **Santa's Chimney Drop** | Left/Right Rooftop Glide + Gift Drop |
| | 20 | **Gingerbread Bake-Off** | 3-Step Cookie Kitchen Builder + Bake |
| | 21 | **Aurora Grand Prix** | Tilt (or Left/Right) Steer + Turbo Boost · 3-lap sky kart race |

---

## 📺 Living Room TV Quick Start

### Option 1: One-Click Windows TV Launcher (Recommended for HDMI / AirPlay)
1. Double-click **`PLAYCAST-TV.bat`** (or run `npm run build` then `npm start`).
2. Click the **Fullscreen (⛶)** button on the TV top bar.
3. Make sure phones are on the **same home Wi-Fi** and scan the QR code on TV!
4. *Windows Firewall note:* If phones don't load the LAN URL on home Wi-Fi, right-click PowerShell → *Run as Administrator* and run `.\allow-lan-firewall.ps1` once to allow TCP port `3000` on your private network.

### Option 2: Cloud / HTTPS Deploy (Play Anywhere + Native iOS Gyroscope Motion!)
Deploy the included `Dockerfile` or `render.yaml` to Render, Fly.io, Railway, or Docker:
```bash
docker compose up --build
```
When hosted over HTTPS, iOS Safari enables native phone-swing motion sensors automatically via the in-game **"Enable Motion Swing"** button!

### Option 3: Cloudflare Workers
```bash
npm run deploy:cf          # from a machine logged in to Cloudflare (wrangler login)
npm run deploy:cf:inline   # from a build sandbox that reaches Cloudflare through a credential proxy
```
Both publish the same app. The second ships the page, script and stylesheet inside the Worker instead of uploading them as files, because Cloudflare's file upload does not work through such a proxy; the artwork must already be on Cloudflare from an earlier normal deploy. See `scripts/deploy-cf-inline.mjs`.

---

## 🧪 Development & Full Test Suite

```bash
npm install
npm run typecheck          # Strict TypeScript check (client + server + shared)
npm run build              # Production Vite client + compiled Node server
npm test                   # 89 automated Vitest tests (all 21 games x 2/4/6/8 players + Board/Cup/Rooms + live 8-phone Socket.IO stress test)
npm run test:e2e           # Live headless Chrome Playwright E2E (1 TV + 8 mobile phones playing ALL 21 games & modes)
```
