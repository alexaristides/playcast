import type { CoopSaveData, CoopSavePlayerSnapshot, GameResultsPayload, PlayerInputPacket } from '../../../shared/types.js';
import { BaseGame, clamp, pickRandom, randRange, safeNumber } from '../BaseGame.js';
import type { UpgradeCard } from './DeadSectorGame.js';

export type WackyWeapon = 'baguette' | 'chicken' | 'cheese' | 'disco';
export type WackyEnemyKind = 'roomba' | 'flamingo' | 'baguette_golem' | 'pigeon' | 'toaster_boss';

interface WackyMutations {
  orbitDucks: number;
  extraProjectiles: number;
  bounces: number;
  sneezeSplit: boolean;
  megaHonk: boolean;
  discoAura: boolean;
  speedMult: number;
  damageMult: number;
  pizzaDrops: boolean;
  pickedHistory: string[];
}

interface QuackPlayer {
  playerId: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  moveX: number;
  moveY: number;
  aimX: number;
  aimY: number;
  manualAimTimer: number;
  firing: boolean;
  fireCooldown: number;
  dashTimer: number;
  dashCooldown: number;
  invulnTimer: number;
  hp: number;
  maxHp: number;
  downed: boolean;
  weapon: WackyWeapon;
  honkWaveTimer: number;
  kills: number;
  combo: number;
  comboTimer: number;
  revives: number;
  lastCallout: string;
  calloutTimer: number;
  mutations: WackyMutations;
  upgradeChoices: UpgradeCard[];
  pickedUpgradeId: string | null;
}

interface WackyEnemy {
  id: number;
  kind: WackyEnemyKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  hp: number;
  maxHp: number;
  radius: number;
  attackTimer: number;
  hitFlash: number;
  phase: number;
  mutated: boolean;
}

interface WackyBullet {
  id: number;
  ownerId: string;
  fromEnemy: boolean;
  kind: WackyWeapon | 'poptart' | 'flamingo_laser' | 'cheese_chunk';
  x: number;
  y: number;
  vx: number;
  vy: number;
  damage: number;
  radius: number;
  bouncesLeft: number;
  pierceLeft: number;
  life: number;
  color: string;
}

interface PizzaPickup {
  id: number;
  x: number;
  y: number;
  life: number;
}

const WACKY_WAVES: Array<{
  stage: number;
  title: string;
  subtitle: string;
  isBoss?: boolean;
  spawns: Array<{ kind: WackyEnemyKind; delay: number }>;
}> = [
  {
    stage: 1,
    title: 'AISLE 9 · ROGUE ROOMBAS',
    subtitle: 'THEY HAVE GAINED SENTIENCE!',
    spawns: [
      { kind: 'roomba', delay: 0.3 },
      { kind: 'roomba', delay: 0.9 },
      { kind: 'roomba', delay: 1.8 },
      { kind: 'pigeon', delay: 2.8 },
      { kind: 'roomba', delay: 3.8 },
      { kind: 'pigeon', delay: 4.9 },
      { kind: 'roomba', delay: 6.0 },
    ],
  },
  {
    stage: 2,
    title: 'BAKERY BRAWL · BAGUETTE GOLEMS',
    subtitle: 'FRESH OUT OF THE CURSED OVEN!',
    spawns: [
      { kind: 'baguette_golem', delay: 0.4 },
      { kind: 'flamingo', delay: 1.4 },
      { kind: 'roomba', delay: 2.3 },
      { kind: 'flamingo', delay: 3.4 },
      { kind: 'baguette_golem', delay: 4.5 },
      { kind: 'pigeon', delay: 5.7 },
      { kind: 'flamingo', delay: 6.8 },
    ],
  },
  {
    stage: 3,
    title: 'FROZEN FOOD FRENZY · NEON STAMPEDE',
    subtitle: 'WATCH OUT FOR LASER FLAMINGOS!',
    spawns: [
      { kind: 'pigeon', delay: 0.3 },
      { kind: 'pigeon', delay: 0.9 },
      { kind: 'flamingo', delay: 1.7 },
      { kind: 'baguette_golem', delay: 2.7 },
      { kind: 'roomba', delay: 3.6 },
      { kind: 'flamingo', delay: 4.6 },
      { kind: 'baguette_golem', delay: 5.8 },
      { kind: 'pigeon', delay: 6.8 },
    ],
  },
  {
    stage: 4,
    title: 'CHECKOUT BOSS · MEGA-TOASTER 9000',
    subtitle: 'DODGE THE FLAMING POP-TARTS!!',
    isBoss: true,
    spawns: [
      { kind: 'toaster_boss', delay: 0.5 },
      { kind: 'roomba', delay: 4.5 },
      { kind: 'flamingo', delay: 9.0 },
    ],
  },
];

export class QuackocalypseGame extends BaseGame {
  private ducks: Record<string, QuackPlayer> = {};
  private enemies: WackyEnemy[] = [];
  private bullets: WackyBullet[] = [];
  private pizzas: PizzaPickup[] = [];
  private seq = 0;

  private loopNum = 1;
  private waveIndex = 0;
  private waveElapsed = 0;
  private spawnedSet = new Set<number>();
  private phaseMode: 'combat' | 'upgrade' | 'loop_choice' | 'continue_prompt' | 'victory' | 'defeat' = 'combat';
  private phaseTimer = 0;
  private continuesLeft = 2;
  private bannerText = 'HONK & LOAD!';
  private bannerSub = 'SURVIVE THE 3AM CURSED SUPERMARKET!';
  private bannerTimer = 2.4;
  private squadKills = 0;
  private squadScore = 0;
  private bossesDefeated = 0;
  private difficultyMult = 1.0;
  private playerScale = 1.0;

  protected onInit(): void {
    if (!this.options.durationOverride) {
      this.duration = 14400;
    }
    const count = Math.max(1, this.players.length);
    this.playerScale = count === 1 ? 1.0 : count === 2 ? 1.35 : count === 3 ? 1.65 : 1.95;
    this.difficultyMult = this.options.difficulty === 'hardcore' ? 1.3 : 1.0;

    const saved = this.options.savedState;
    if (saved && saved.version === 1 && saved.gameId === 'quackocalypse') {
      this.restoreFromSave(saved);
      return;
    }

    const startStage = clamp(Math.floor(this.options.startStage ?? 1), 1, 4);
    this.waveIndex = Math.max(0, WACKY_WAVES.findIndex((w) => w.stage === startStage));

    this.players.forEach((p, idx) => {
      this.ducks[p.id] = this.createInitialDuck(p.id, idx, count);
      this.playerStatus[p.id] = 'HP 100 · BAGUETTE';
    });

    this.loadWave(this.waveIndex);
  }

  private createInitialDuck(playerId: string, idx: number, count: number): QuackPlayer {
    const ang = (Math.PI * 2 * idx) / Math.max(1, count);
    const dist = count === 1 ? 0 : 0.24;
    return {
      playerId,
      x: Math.cos(ang) * dist,
      y: Math.sin(ang) * dist,
      vx: 0,
      vy: 0,
      moveX: 0,
      moveY: 0,
      aimX: 1,
      aimY: 0,
      manualAimTimer: 0,
      firing: false,
      fireCooldown: 0,
      dashTimer: 0,
      dashCooldown: 0,
      invulnTimer: 0,
      hp: 100,
      maxHp: 100,
      downed: false,
      weapon: 'baguette',
      honkWaveTimer: 0,
      kills: 0,
      combo: 0,
      comboTimer: 0,
      revives: 0,
      lastCallout: '',
      calloutTimer: 0,
      mutations: {
        orbitDucks: 0,
        extraProjectiles: 0,
        bounces: 0,
        sneezeSplit: false,
        megaHonk: false,
        discoAura: false,
        speedMult: 1,
        damageMult: 1,
        pizzaDrops: false,
        pickedHistory: [],
      },
      upgradeChoices: [],
      pickedUpgradeId: null,
    };
  }

  public override exportSaveData(): CoopSaveData | null {
    if (this.phaseMode === 'victory' || this.phaseMode === 'defeat') return null;
    const w = this.currentWave();
    const savePhase: CoopSaveData['phaseMode'] =
      this.phaseMode === 'upgrade' ? 'upgrade' : this.phaseMode === 'loop_choice' ? 'loop_choice' : 'combat';

    return {
      version: 1,
      gameId: 'quackocalypse',
      savedAt: Date.now(),
      loopNum: this.loopNum,
      stage: w.stage,
      encounterIndex: this.waveIndex,
      continuesLeft: this.continuesLeft,
      elapsed: Math.floor(this.elapsed),
      difficulty: this.difficultyMult > 1.1 ? 'hardcore' : 'normal',
      squadScore: this.squadScore,
      squadKills: this.squadKills,
      bossesDefeated: this.bossesDefeated,
      phaseMode: savePhase,
      players: this.players.map((p) => {
        const d = this.ducks[p.id];
        return {
          name: p.name,
          score: this.scores[p.id] ?? 0,
          hp: d ? Math.max(1, Math.round(d.hp)) : 100,
          maxHp: d?.maxHp ?? 100,
          kills: d?.kills ?? 0,
          revives: d?.revives ?? 0,
          data: d
            ? {
                weapon: d.weapon,
                mutations: {
                  ...d.mutations,
                  pickedHistory: [...d.mutations.pickedHistory],
                },
              }
            : {},
        };
      }),
    };
  }

  private restoreFromSave(save: CoopSaveData): void {
    const count = Math.max(1, this.players.length);
    this.loopNum = clamp(Math.floor(safeNumber(save.loopNum, 1)), 1, 99);
    this.waveIndex = clamp(Math.floor(safeNumber(save.encounterIndex, 0)), 0, WACKY_WAVES.length - 1);
    this.continuesLeft = clamp(Math.floor(safeNumber(save.continuesLeft, 2)), 0, 3);
    this.elapsed = Math.max(0, safeNumber(save.elapsed, 0));
    this.difficultyMult = save.difficulty === 'hardcore' ? 1.3 : 1.0;
    this.squadScore = Math.max(0, Math.round(safeNumber(save.squadScore, 0)));
    this.squadKills = Math.max(0, Math.round(safeNumber(save.squadKills, 0)));
    this.bossesDefeated = Math.max(0, Math.round(safeNumber(save.bossesDefeated, 0)));

    const savedList: CoopSavePlayerSnapshot[] = Array.isArray(save.players) ? save.players : [];
    const usedSaved = new Set<number>();

    const pickSavedForPlayer = (name: string, seatIdx: number): CoopSavePlayerSnapshot | null => {
      const norm = name.trim().toLowerCase();
      const byName = savedList.findIndex((sp, i) => !usedSaved.has(i) && sp.name?.trim().toLowerCase() === norm);
      if (byName >= 0) {
        usedSaved.add(byName);
        return savedList[byName];
      }
      if (seatIdx < savedList.length && !usedSaved.has(seatIdx)) {
        usedSaved.add(seatIdx);
        return savedList[seatIdx];
      }
      const anyFree = savedList.findIndex((_, i) => !usedSaved.has(i));
      if (anyFree >= 0) {
        usedSaved.add(anyFree);
        return savedList[anyFree];
      }
      return null;
    };

    const validWeapons: WackyWeapon[] = ['baguette', 'chicken', 'cheese', 'disco'];
    this.players.forEach((p, idx) => {
      const d = this.createInitialDuck(p.id, idx, count);
      const sp = pickSavedForPlayer(p.name, idx);
      const rawData = (sp?.data && typeof sp.data === 'object' ? sp.data : {}) as Record<string, unknown>;

      if (sp) {
        this.scores[p.id] = Math.max(0, Math.round(safeNumber(sp.score, 0)));
        d.maxHp = clamp(Math.round(safeNumber(sp.maxHp, 100)), 80, 400);
        d.hp = clamp(Math.round(safeNumber(sp.hp, d.maxHp)), Math.round(d.maxHp * 0.5), d.maxHp);
        d.kills = Math.max(0, Math.round(safeNumber(sp.kills, 0)));
        d.revives = Math.max(0, Math.round(safeNumber(sp.revives, 0)));
        if (typeof rawData.weapon === 'string' && validWeapons.includes(rawData.weapon as WackyWeapon)) {
          d.weapon = rawData.weapon as WackyWeapon;
        }
        const m = (rawData.mutations && typeof rawData.mutations === 'object' ? rawData.mutations : null) as Record<string, unknown> | null;
        if (m) {
          d.mutations.orbitDucks = clamp(Math.round(safeNumber(m.orbitDucks, 0)), 0, 8);
          d.mutations.extraProjectiles = clamp(Math.round(safeNumber(m.extraProjectiles, 0)), 0, 6);
          d.mutations.bounces = clamp(Math.round(safeNumber(m.bounces, 0)), 0, 6);
          d.mutations.sneezeSplit = Boolean(m.sneezeSplit);
          d.mutations.megaHonk = Boolean(m.megaHonk);
          d.mutations.discoAura = Boolean(m.discoAura);
          d.mutations.speedMult = clamp(safeNumber(m.speedMult, 1), 0.8, 3);
          d.mutations.damageMult = clamp(safeNumber(m.damageMult, 1), 0.8, 5);
          d.mutations.pizzaDrops = Boolean(m.pizzaDrops);
          if (Array.isArray(m.pickedHistory)) {
            d.mutations.pickedHistory = m.pickedHistory.filter((x): x is string => typeof x === 'string').slice(-32);
          }
        }
      } else if (this.loopNum > 1 || this.waveIndex >= 1) {
        const tiers = (this.loopNum - 1) * 2 + this.waveIndex;
        d.maxHp += Math.min(80, tiers * 15);
        d.hp = d.maxHp;
        d.mutations.damageMult = Number((1 + tiers * 0.15).toFixed(2));
        d.mutations.orbitDucks = Math.min(2, tiers);
      }

      this.ducks[p.id] = d;
      this.playerStatus[p.id] = `HP ${d.hp}/${d.maxHp} · ${d.weapon.toUpperCase()}`;
    });

    this.loadWave(this.waveIndex);
    if (save.phaseMode === 'upgrade') {
      this.openMutationDraft();
      this.bannerText = 'SAVED RUN RESUMED!';
      this.bannerSub = `LOOP ${this.loopNum} · PICK YOUR WACKY MUTATION!`;
      this.bannerTimer = 2.6;
    } else if (save.phaseMode === 'loop_choice') {
      this.phaseMode = 'loop_choice';
      this.phaseTimer = 45;
      this.bannerText = `LOOP ${this.loopNum} RESUMED!`;
      this.bannerSub = 'ENTER LOOP OVERDRIVE OR CHECK OUT WITH VICTORY!';
      this.bannerTimer = 2.8;
    } else {
      this.bannerText = 'SAVED RUN RESUMED!';
      this.bannerSub = `LOOP ${this.loopNum} · ${this.currentWave().title}`;
      this.bannerTimer = 2.6;
    }
  }

  private currentWave() {
    return WACKY_WAVES[clamp(this.waveIndex, 0, WACKY_WAVES.length - 1)];
  }

  private loadWave(idx: number): void {
    this.waveIndex = idx;
    this.waveElapsed = 0;
    this.spawnedSet.clear();
    this.enemies = [];
    this.bullets = [];
    this.phaseMode = 'combat';
    const w = this.currentWave();
    this.bannerText = w.isBoss ? `BOSS: MEGA-TOASTER 9000!` : `WAVE ${w.stage}/4`;
    this.bannerSub = `LOOP ${this.loopNum} · ${w.title}`;
    this.bannerTimer = 2.5;
    this.hudMessage = `LOOP ${this.loopNum} · ${w.title}`;
    if (w.isBoss) this.emitSound('boss_roar', 1.25);
  }

  public handleCoopAction(action: string): boolean {
    if (this.phase !== 'playing') return false;
    if (action === 'skip_upgrades' && this.phaseMode === 'upgrade') {
      this.finalizeUpgrades();
      return true;
    }
    if (action === 'use_continue' && this.phaseMode === 'continue_prompt' && this.continuesLeft > 0) {
      this.continuesLeft -= 1;
      for (const d of Object.values(this.ducks)) {
        d.downed = false;
        d.hp = d.maxHp;
        d.invulnTimer = 2.0;
        d.combo = 0;
      }
      this.loadWave(this.waveIndex);
      this.bannerText = 'TROLLEY RESPAWN!';
      this.bannerSub = `${this.continuesLeft} CONTINUE${this.continuesLeft === 1 ? '' : 'S'} LEFT`;
      this.bannerTimer = 2.2;
      this.emitSound('go');
      return true;
    }
    if (action === 'decline_continue' && this.phaseMode === 'continue_prompt') {
      this.phaseMode = 'defeat';
      this.phaseTimer = 1.6;
      this.bannerText = 'CLEANUP ON AISLE 9!';
      this.bannerSub = `REACHED LOOP ${this.loopNum} · WAVE ${this.currentWave().stage}/4`;
      this.bannerTimer = 2.0;
      this.emitSound('wrong');
      return true;
    }
    if (action === 'next_loop' && this.phaseMode === 'loop_choice') {
      this.loopNum += 1;
      this.continuesLeft = Math.min(3, this.continuesLeft + 1);
      for (const d of Object.values(this.ducks)) {
        d.downed = false;
        d.hp = d.maxHp;
        d.invulnTimer = 1.8;
      }
      this.loadWave(0);
      this.bannerText = `LOOP ${this.loopNum} · HYPER-MALL!`;
      this.bannerSub = 'MUTATED APPLIANCES · KEEP ALL MUTATIONS · +1 CONTINUE!';
      this.bannerTimer = 2.8;
      this.emitSound('boss_roar', 1.3);
      return true;
    }
    if (action === 'extract_win' && this.phaseMode === 'loop_choice') {
      this.phaseMode = 'victory';
      this.phaseTimer = 1.8;
      this.bannerText = 'MALL CONQUERED!';
      this.bannerSub = `LOOP ${this.loopNum} CLEARED · ${this.squadKills} WEIRDOS BONKED!`;
      this.bannerTimer = 2.5;
      this.emitSound('win');
      return true;
    }
    return false;
  }

  private buildMutationCards(d: QuackPlayer): UpgradeCard[] {
    const pool: UpgradeCard[] = [
      { id: 'wep:cheese', title: 'Cheese-Grater Gatling', desc: 'Rapid-fire molten cheddar bullet hose!', category: 'weapon', accent: '#FACC15', tag: 'WEAPON' },
      { id: 'wep:chicken', title: 'Rubber-Chicken Boomerang', desc: 'Piercing screaming chickens that bonk through crowds!', category: 'weapon', accent: '#FB923C', tag: 'WEAPON' },
      { id: 'wep:disco', title: 'Disco-Ball Laser', desc: 'High-damage piercing rainbow disco beams!', category: 'weapon', accent: '#E879F9', tag: 'WEAPON' },
      { id: 'mut:orbit_ducks', title: 'Orbiting Rubber Ducks', desc: '+2 chaotic rubber ducks orbit you & slap enemies!', category: 'tactical', accent: '#FDE047', tag: 'ORBITAL' },
      { id: 'mut:extra_shot', title: 'Twin-Barrel Nonsense', desc: '+1 extra wacky projectile per shot & +15% DMG!', category: 'offense', accent: '#EF4444', tag: 'MULTISHOT' },
      { id: 'mut:bounce', title: 'Pinball Aisles', desc: 'Projectiles bounce off walls +2 extra times!', category: 'offense', accent: '#38BDF8', tag: 'BOUNCY' },
      { id: 'mut:espresso', title: 'Triple Espresso Legs', desc: '+25% Turbo Speed & faster Belly-Flop Dash!', category: 'tactical', accent: '#34D399', tag: 'SPEED' },
      { id: 'mut:pizza', title: 'Free Pizza Coupon', desc: '+35 Max HP, Heal +50 & weirdos drop Pizza Slices!', category: 'defense', accent: '#F43F5E', tag: 'PIZZA' },
    ];
    if (!d.mutations.sneezeSplit) {
      pool.push({ id: 'mut:sneeze', title: 'Exploding Sneeze Bullets', desc: 'Every kill bursts into 3 flying cheese chunks!', category: 'offense', accent: '#F97316', tag: 'CHAOS' });
    }
    if (!d.mutations.megaHonk) {
      pool.push({ id: 'mut:honk', title: 'MEGA-HONK Belly-Flop', desc: 'Dashing blasts a huge sonic HONK that knocks back everyone!', category: 'tactical', accent: '#22D3EE', tag: 'HONK!' });
    }
    if (!d.mutations.discoAura) {
      pool.push({ id: 'mut:disco_aura', title: 'Disco Fever Aura', desc: 'Pulsing rainbow floor ring zaps nearby appliances!', category: 'offense', accent: '#C084FC', tag: 'AURA' });
    }
    return [...pool].sort(() => Math.random() - 0.5).slice(0, 3);
  }

  private applyMutation(d: QuackPlayer, id: string): boolean {
    if (d.pickedUpgradeId) return false;
    const card = d.upgradeChoices.find((c) => c.id === id) ?? d.upgradeChoices[0];
    if (!card) return false;
    d.pickedUpgradeId = card.id;
    d.mutations.pickedHistory.push(card.title);

    if (card.id.startsWith('wep:')) {
      d.weapon = card.id.slice(4) as WackyWeapon;
      d.mutations.damageMult = Number((d.mutations.damageMult + 0.15).toFixed(2));
    } else if (card.id === 'mut:orbit_ducks') {
      d.mutations.orbitDucks = Math.min(8, d.mutations.orbitDucks + 2);
    } else if (card.id === 'mut:extra_shot') {
      d.mutations.extraProjectiles = Math.min(5, d.mutations.extraProjectiles + 1);
      d.mutations.damageMult = Number((d.mutations.damageMult + 0.15).toFixed(2));
    } else if (card.id === 'mut:bounce') {
      d.mutations.bounces = Math.min(6, d.mutations.bounces + 2);
    } else if (card.id === 'mut:espresso') {
      d.mutations.speedMult = Number((d.mutations.speedMult + 0.25).toFixed(2));
    } else if (card.id === 'mut:pizza') {
      d.maxHp += 35;
      d.hp = Math.min(d.maxHp, d.hp + 50);
      d.downed = false;
      d.mutations.pizzaDrops = true;
    } else if (card.id === 'mut:sneeze') {
      d.mutations.sneezeSplit = true;
    } else if (card.id === 'mut:honk') {
      d.mutations.megaHonk = true;
    } else if (card.id === 'mut:disco_aura') {
      d.mutations.discoAura = true;
    }
    this.setCallout(d, `MUTATED: ${card.title.toUpperCase()}!`);
    this.emitSound('coin', 1.25);
    return true;
  }

  private openMutationDraft(): void {
    this.phaseMode = 'upgrade';
    this.phaseTimer = 18;
    this.bannerText = 'AISLE CLEARED!';
    this.bannerSub = 'DRAFT 1 WACKY MUTATION!';
    this.bannerTimer = 2.0;
    for (const d of Object.values(this.ducks)) {
      d.pickedUpgradeId = null;
      d.upgradeChoices = this.buildMutationCards(d);
      if (d.downed) {
        d.downed = false;
        d.hp = Math.round(d.maxHp * 0.5);
      } else {
        d.hp = Math.min(d.maxHp, d.hp + 20);
      }
    }
  }

  private finalizeUpgrades(): void {
    for (const d of Object.values(this.ducks)) {
      if (!d.pickedUpgradeId && d.upgradeChoices.length > 0) {
        this.applyMutation(d, d.upgradeChoices[0].id);
      }
    }
    const nextIdx = this.waveIndex + 1;
    if (nextIdx >= WACKY_WAVES.length) {
      this.phaseMode = 'loop_choice';
      this.phaseTimer = 45;
      this.emitSound('win');
    } else {
      this.loadWave(nextIdx);
      this.emitSound('go');
    }
  }

  private setCallout(d: QuackPlayer, msg: string): void {
    d.lastCallout = msg;
    d.calloutTimer = 1.2;
  }

  private spawnEnemy(kind: WackyEnemyKind): void {
    // Spawn along edges of the supermarket arena
    const side = Math.floor(Math.random() * 4);
    const x = side === 0 ? -0.92 : side === 1 ? 0.92 : randRange(-0.8, 0.8);
    const y = side === 2 ? -0.88 : side === 3 ? 0.88 : randRange(-0.75, 0.75);
    const baseHp: Record<WackyEnemyKind, number> = {
      roomba: 44,
      pigeon: 34,
      flamingo: 52,
      baguette_golem: 115,
      toaster_boss: 520,
    };
    const radius: Record<WackyEnemyKind, number> = {
      roomba: 0.068,
      pigeon: 0.06,
      flamingo: 0.072,
      baguette_golem: 0.095,
      toaster_boss: 0.16,
    };
    const loopScale = 1 + (this.loopNum - 1) * 0.34;
    const hp = Math.round(baseHp[kind] * (kind === 'toaster_boss' ? this.playerScale : 0.9 + this.playerScale * 0.14) * this.difficultyMult * loopScale);
    this.enemies.push({
      id: ++this.seq,
      kind,
      x: kind === 'toaster_boss' ? 0 : x,
      y: kind === 'toaster_boss' ? -0.58 : y,
      vx: 0,
      vy: 0,
      hp,
      maxHp: hp,
      radius: radius[kind],
      attackTimer: randRange(1.4, 2.5),
      hitFlash: 0,
      phase: 1,
      mutated: this.loopNum > 1,
    });
  }

  protected onInput(playerId: string, packet: PlayerInputPacket): void {
    const d = this.ducks[playerId];
    if (!d) return;

    if (packet.type === 'pick_upgrade' && this.phaseMode === 'upgrade') {
      if (typeof packet.upgradeId === 'string') this.applyMutation(d, packet.upgradeId);
      return;
    }

    if (packet.type === 'coop_action' && typeof packet.action === 'string') {
      this.handleCoopAction(packet.action);
      return;
    }

    if (packet.type === 'move') {
      const mx = clamp(safeNumber(packet.x, 0), -1, 1);
      const my = clamp(safeNumber(packet.y, 0), -1, 1);
      const mag = Math.hypot(mx, my);
      d.moveX = mag > 1 ? mx / mag : mx;
      d.moveY = mag > 1 ? my / mag : my;
      if (mag > 0.25 && d.manualAimTimer <= 0) {
        d.aimX = d.moveX / Math.max(0.01, Math.hypot(d.moveX, d.moveY));
        d.aimY = d.moveY / Math.max(0.01, Math.hypot(d.moveX, d.moveY));
      }
      return;
    }

    if (packet.type === 'aim') {
      const ax = clamp(safeNumber(packet.x, 0), -1, 1);
      const ay = clamp(safeNumber(packet.y, 0), -1, 1);
      const mag = Math.hypot(ax, ay);
      if (mag > 0.2) {
        d.aimX = ax / mag;
        d.aimY = ay / mag;
        d.manualAimTimer = 0.65;
      }
      return;
    }

    if (packet.type === 'fire') {
      d.firing = Boolean(packet.active);
      if (d.firing) this.tryFire(d);
      return;
    }

    if (packet.type === 'shoot') {
      this.tryFire(d);
      return;
    }

    if (packet.type === 'dash' || packet.type === 'action') {
      this.tryDash(d);
    }
  }

  private tryDash(d: QuackPlayer): void {
    if (this.phaseMode !== 'combat' || d.downed || d.dashCooldown > 0) return;
    const dx = Math.hypot(d.moveX, d.moveY) > 0.2 ? d.moveX : d.aimX;
    const dy = Math.hypot(d.moveX, d.moveY) > 0.2 ? d.moveY : d.aimY;
    const len = Math.max(0.01, Math.hypot(dx, dy));
    d.vx = (dx / len) * 1.65;
    d.vy = (dy / len) * 1.65;
    d.dashTimer = 0.24;
    d.invulnTimer = 0.36;
    d.dashCooldown = Math.max(0.55, 1.25 / d.mutations.speedMult);
    this.emitSound('whoosh', 1.35);

    if (d.mutations.megaHonk) {
      d.honkWaveTimer = 0.4;
      this.setCallout(d, 'MEGA-HONK!!');
      this.emitSound('boom', 1.45);
      for (const e of this.enemies) {
        if (e.hp <= 0) continue;
        const dist = Math.hypot(e.x - d.x, e.y - d.y);
        if (dist < 0.45) {
          e.hp -= Math.round(42 * d.mutations.damageMult);
          e.hitFlash = 1;
          const nx = (e.x - d.x) / Math.max(0.01, dist);
          const ny = (e.y - d.y) / Math.max(0.01, dist);
          e.x = clamp(e.x + nx * 0.16, -0.9, 0.9);
          e.y = clamp(e.y + ny * 0.16, -0.84, 0.84);
          if (e.hp <= 0) this.onEnemyKilled(e, d);
        }
      }
    } else {
      this.setCallout(d, 'BELLY-FLOP!');
    }
  }

  private tryFire(d: QuackPlayer): void {
    if (this.phaseMode !== 'combat' || d.downed || d.fireCooldown > 0) return;

    // Smart auto-aim toward nearest weirdo if player isn't actively using Right Stick
    let ax = d.aimX;
    let ay = d.aimY;
    if (d.manualAimTimer <= 0 && this.enemies.length > 0) {
      let best: WackyEnemy | null = null;
      let bestD = Infinity;
      for (const e of this.enemies) {
        if (e.hp <= 0) continue;
        const dist = Math.hypot(e.x - d.x, e.y - d.y);
        if (dist < bestD) {
          bestD = dist;
          best = e;
        }
      }
      if (best) {
        const len = Math.max(0.01, Math.hypot(best.x - d.x, best.y - d.y));
        ax = (best.x - d.x) / len;
        ay = (best.y - d.y) / len;
        d.aimX = ax;
        d.aimY = ay;
      }
    }

    const baseAngle = Math.atan2(ay, ax);
    const totalShots = 1 + d.mutations.extraProjectiles;
    const isCheese = d.weapon === 'cheese';
    const isDisco = d.weapon === 'disco';
    const isChicken = d.weapon === 'chicken';

    d.fireCooldown = isCheese ? 0.1 : isDisco ? 0.26 : isChicken ? 0.28 : 0.2;
    const dmg = Math.round((isCheese ? 16 : isDisco ? 42 : isChicken ? 34 : 28) * d.mutations.damageMult);
    const speed = isDisco ? 1.85 : isCheese ? 1.45 : 1.25;
    const col = isDisco ? '#E879F9' : isCheese ? '#FACC15' : isChicken ? '#FB923C' : '#FDE68A';

    for (let i = 0; i < totalShots; i++) {
      const spread = totalShots === 1 ? 0 : ((i / (totalShots - 1)) - 0.5) * Math.min(0.65, 0.2 * totalShots);
      const ang = baseAngle + spread;
      this.bullets.push({
        id: ++this.seq,
        ownerId: d.playerId,
        fromEnemy: false,
        kind: d.weapon,
        x: d.x + Math.cos(ang) * 0.06,
        y: d.y + Math.sin(ang) * 0.06,
        vx: Math.cos(ang) * speed,
        vy: Math.sin(ang) * speed,
        damage: dmg,
        radius: isDisco ? 0.036 : 0.03,
        bouncesLeft: d.mutations.bounces,
        pierceLeft: isDisco || isChicken ? 2 : 0,
        life: 1.45,
        color: col,
      });
    }
    this.emitSound(isDisco ? 'pop' : 'gunshot', isCheese ? 1.4 : isChicken ? 1.7 : 1.15);
  }

  private onEnemyKilled(e: WackyEnemy, killer: QuackPlayer): void {
    e.hp = 0;
    killer.kills += 1;
    killer.combo += 1;
    killer.comboTimer = 4.0;
    this.squadKills += 1;
    if (e.kind === 'toaster_boss') {
      this.bossesDefeated += 1;
      const w = this.currentWave();
      for (let i = 0; i < w.spawns.length; i++) this.spawnedSet.add(i);
      this.bullets = this.bullets.filter((b) => !b.fromEnemy);
      for (const other of this.enemies) {
        if (other !== e && other.hp > 0) other.hp = 0;
      }
    }

    const basePts: Record<WackyEnemyKind, number> = {
      roomba: 90,
      pigeon: 110,
      flamingo: 140,
      baguette_golem: 220,
      toaster_boss: 1500,
    };
    const pts = Math.round(basePts[e.kind] * (1 + Math.min(2, killer.combo * 0.1)) * (1 + (this.loopNum - 1) * 0.25));
    this.addScore(killer.playerId, pts);
    this.squadScore += pts;

    // Exploding Sneeze Bullets mutation!
    if (killer.mutations.sneezeSplit) {
      for (let i = 0; i < 3; i++) {
        const ang = (Math.PI * 2 * i) / 3 + Math.random();
        this.bullets.push({
          id: ++this.seq,
          ownerId: killer.playerId,
          fromEnemy: false,
          kind: 'cheese_chunk',
          x: e.x,
          y: e.y,
          vx: Math.cos(ang) * 1.1,
          vy: Math.sin(ang) * 1.1,
          damage: Math.round(22 * killer.mutations.damageMult),
          radius: 0.026,
          bouncesLeft: 1,
          pierceLeft: 0,
          life: 0.7,
          color: '#FACC15',
        });
      }
    }

    // Pizza slice healing drops!
    if (Math.random() < (killer.mutations.pizzaDrops ? 0.34 : 0.14) || e.kind === 'toaster_boss') {
      this.pizzas.push({ id: ++this.seq, x: e.x, y: e.y, life: 12 });
    }

    if (e.kind === 'toaster_boss') {
      this.emitSound('boom', 0.85);
      this.emitImpact({
        playerId: killer.playerId,
        power: 1.0,
        x: (e.x + 1) * 0.5,
        y: (e.y + 1) * 0.5,
        kind: 'explosion',
        freezeMs: 110,
        shakePx: 28,
        label: 'TOASTED!!',
      });
    } else {
      this.emitSound('smash', 1.25);
    }
  }

  protected onTick(dt: number): void {
    if (this.bannerTimer > 0) this.bannerTimer = Math.max(0, this.bannerTimer - dt);

    if (this.phaseMode === 'victory' || this.phaseMode === 'defeat') {
      this.phaseTimer -= dt;
      if (this.phaseTimer <= 0) this.forceFinish();
      return;
    }

    if (this.phaseMode === 'upgrade') {
      this.phaseTimer -= dt;
      for (const p of this.players) {
        const d = this.ducks[p.id];
        if (p.isBot && d && !d.pickedUpgradeId && this.phaseTimer <= 16.8 && d.upgradeChoices.length > 0) {
          this.applyMutation(d, pickRandom(d.upgradeChoices).id);
        }
      }
      const allPicked = this.players.every((p) => p.connected === false || Boolean(this.ducks[p.id]?.pickedUpgradeId));
      if (allPicked || this.phaseTimer <= 0) this.finalizeUpgrades();
      return;
    }

    if (this.phaseMode === 'continue_prompt') {
      this.phaseTimer -= dt;
      if (this.phaseTimer <= 0) this.handleCoopAction('decline_continue');
      return;
    }

    if (this.phaseMode === 'loop_choice') {
      this.phaseTimer -= dt;
      if (this.phaseTimer <= 0) this.handleCoopAction('extract_win');
      return;
    }

    // Combat Phase!
    const w = this.currentWave();
    this.waveElapsed += dt;

    for (let i = 0; i < w.spawns.length; i++) {
      if (this.spawnedSet.has(i)) continue;
      if (this.waveElapsed >= w.spawns[i].delay) {
        this.spawnedSet.add(i);
        this.spawnEnemy(w.spawns[i].kind);
        if (!w.isBoss && (this.players.length >= 3 || this.loopNum >= 2) && i % 2 === 0) {
          this.spawnEnemy(w.spawns[i].kind);
        }
      }
    }

    // Step players
    for (const d of Object.values(this.ducks)) {
      if (d.fireCooldown > 0) d.fireCooldown = Math.max(0, d.fireCooldown - dt);
      if (d.dashCooldown > 0) d.dashCooldown = Math.max(0, d.dashCooldown - dt);
      if (d.invulnTimer > 0) d.invulnTimer = Math.max(0, d.invulnTimer - dt);
      if (d.manualAimTimer > 0) d.manualAimTimer = Math.max(0, d.manualAimTimer - dt);
      if (d.honkWaveTimer > 0) d.honkWaveTimer = Math.max(0, d.honkWaveTimer - dt);
      if (d.calloutTimer > 0) {
        d.calloutTimer = Math.max(0, d.calloutTimer - dt);
        if (d.calloutTimer === 0) d.lastCallout = '';
      }
      if (d.comboTimer > 0) {
        d.comboTimer = Math.max(0, d.comboTimer - dt);
        if (d.comboTimer === 0) d.combo = 0;
      }

      if (!d.downed) {
        if (d.dashTimer > 0) {
          d.dashTimer = Math.max(0, d.dashTimer - dt);
          d.x = clamp(d.x + d.vx * dt, -0.92, 0.92);
          d.y = clamp(d.y + d.vy * dt, -0.84, 0.84);
        } else {
          const speed = 0.62 * d.mutations.speedMult;
          d.x = clamp(d.x + d.moveX * speed * dt, -0.92, 0.92);
          d.y = clamp(d.y + d.moveY * speed * dt, -0.84, 0.84);
        }

        if (d.firing) this.tryFire(d);

        // Co-Op Touch/Dash Revive! Walk or belly-flop over a downed cousin to pick them right up!
        for (const ally of Object.values(this.ducks)) {
          if (ally.playerId !== d.playerId && ally.downed && Math.hypot(ally.x - d.x, ally.y - d.y) < 0.14) {
            ally.downed = false;
            ally.hp = Math.round(ally.maxHp * 0.6);
            ally.invulnTimer = 1.6;
            d.revives += 1;
            this.addScore(d.playerId, 200);
            this.setCallout(d, 'COUSIN REVIVED! +200');
            this.setCallout(ally, 'BACK IN THE CART!');
            this.emitSound('heal');
          }
        }

        // Orbiting Rubber Ducks damage nearby weirdos!
        if (d.mutations.orbitDucks > 0) {
          for (let k = 0; k < d.mutations.orbitDucks; k++) {
            const ang = this.elapsed * 4.5 + (Math.PI * 2 * k) / d.mutations.orbitDucks;
            const ox = d.x + Math.cos(ang) * 0.16;
            const oy = d.y + Math.sin(ang) * 0.16;
            for (const e of this.enemies) {
              if (e.hp > 0 && Math.hypot(e.x - ox, e.y - oy) < e.radius + 0.045) {
                e.hp -= 28 * d.mutations.damageMult * dt * 4;
                e.hitFlash = 0.6;
                if (e.hp <= 0) this.onEnemyKilled(e, d);
              }
            }
          }
        }

        // Disco Fever Aura pulses damage in a neon ring!
        if (d.mutations.discoAura) {
          for (const e of this.enemies) {
            if (e.hp > 0 && Math.hypot(e.x - d.x, e.y - d.y) < 0.28) {
              e.hp -= 22 * d.mutations.damageMult * dt;
              if (e.hp <= 0) this.onEnemyKilled(e, d);
            }
          }
        }
      }

      this.playerStatus[d.playerId] = d.downed ? 'DOWNED · NEED REVIVE!' : `HP ${d.hp}/${d.maxHp} · ${d.weapon.toUpperCase()}`;
    }

    // Collect Pizza Slices
    for (let i = this.pizzas.length - 1; i >= 0; i--) {
      const pz = this.pizzas[i];
      pz.life -= dt;
      if (pz.life <= 0) {
        this.pizzas.splice(i, 1);
        continue;
      }
      for (const d of Object.values(this.ducks)) {
        if (!d.downed && Math.hypot(d.x - pz.x, d.y - pz.y) < 0.11) {
          d.hp = Math.min(d.maxHp, d.hp + 28);
          this.setCallout(d, 'DELICIOUS PIZZA! +28 HP');
          this.emitSound('heal');
          this.pizzas.splice(i, 1);
          break;
        }
      }
    }

    // Step Enemies
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (e.hp <= 0) {
        this.enemies.splice(i, 1);
        continue;
      }
      if (e.hitFlash > 0) e.hitFlash = Math.max(0, e.hitFlash - dt * 5);

      const alive = Object.values(this.ducks).filter((d) => !d.downed);
      const target = alive.sort((a, b) => Math.hypot(a.x - e.x, a.y - e.y) - Math.hypot(b.x - e.x, b.y - e.y))[0];
      if (!target) continue;

      const dx = target.x - e.x;
      const dy = target.y - e.y;
      const dist = Math.max(0.01, Math.hypot(dx, dy));
      const spdMap: Record<WackyEnemyKind, number> = {
        roomba: 0.34,
        pigeon: 0.44,
        flamingo: 0.22,
        baguette_golem: 0.2,
        toaster_boss: 0.18,
      };
      const spd = spdMap[e.kind] * (1 + (this.loopNum - 1) * 0.1);

      if (e.kind !== 'flamingo' || dist > 0.45) {
        e.x = clamp(e.x + (dx / dist) * spd * dt, -0.92, 0.92);
        e.y = clamp(e.y + (dy / dist) * spd * dt, -0.84, 0.84);
      }

      // Flamingo lasers & Mega-Toaster 9000 Flaming Pop-Tart spiral barrage!
      if (e.kind === 'flamingo' || e.kind === 'toaster_boss') {
        e.attackTimer -= dt;
        if (e.attackTimer <= 0) {
          if (e.kind === 'flamingo') {
            e.attackTimer = 2.4 / this.difficultyMult;
            this.bullets.push({
              id: ++this.seq,
              ownerId: '',
              fromEnemy: true,
              kind: 'flamingo_laser',
              x: e.x,
              y: e.y,
              vx: (dx / dist) * 0.72,
              vy: (dy / dist) * 0.72,
              damage: 14,
              radius: 0.03,
              bouncesLeft: 0,
              pierceLeft: 0,
              life: 2.5,
              color: '#F472B6',
            });
          } else {
            const enraged = e.hp < e.maxHp * 0.5;
            e.phase = enraged ? 2 : 1;
            e.attackTimer = enraged ? 1.5 : 2.1;
            const count = enraged ? 8 : 5;
            const baseA = Math.atan2(dy, dx);
            for (let k = 0; k < count; k++) {
              const a = baseA + (Math.PI * 2 * k) / count;
              this.bullets.push({
                id: ++this.seq,
                ownerId: '',
                fromEnemy: true,
                kind: 'poptart',
                x: e.x,
                y: e.y,
                vx: Math.cos(a) * 0.62,
                vy: Math.sin(a) * 0.62,
                damage: 18,
                radius: 0.036,
                bouncesLeft: 0,
                pierceLeft: 0,
                life: 3.0,
                color: '#FB923C',
              });
            }
            this.emitSound('boom', 1.4);
          }
        }
      }

      // Contact collision with players
      for (const d of alive) {
        if (d.invulnTimer > 0) continue;
        if (Math.hypot(d.x - e.x, d.y - e.y) < e.radius + 0.055) {
          const dmg = Math.round((e.kind === 'toaster_boss' ? 22 : e.kind === 'baguette_golem' ? 18 : 13) * this.difficultyMult);
          d.hp = Math.max(0, d.hp - dmg);
          d.invulnTimer = 0.85;
          d.combo = 0;
          this.emitSound('hurt');
          if (d.hp <= 0) {
            d.downed = true;
            this.setCallout(d, 'CART FLIPPED! NEED REVIVE!');
          }
        }
      }
    }

    // Step Bullets
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const b = this.bullets[i];
      b.life -= dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;

      if (b.x < -0.95 || b.x > 0.95) {
        if (b.bouncesLeft > 0) {
          b.bouncesLeft -= 1;
          b.vx *= -1;
          b.x = clamp(b.x, -0.94, 0.94);
        } else {
          this.bullets.splice(i, 1);
          continue;
        }
      }
      if (b.y < -0.88 || b.y > 0.88) {
        if (b.bouncesLeft > 0) {
          b.bouncesLeft -= 1;
          b.vy *= -1;
          b.y = clamp(b.y, -0.87, 0.87);
        } else {
          this.bullets.splice(i, 1);
          continue;
        }
      }
      if (b.life <= 0) {
        this.bullets.splice(i, 1);
        continue;
      }

      if (b.fromEnemy) {
        for (const d of Object.values(this.ducks)) {
          if (!d.downed && d.invulnTimer <= 0 && Math.hypot(d.x - b.x, d.y - b.y) < b.radius + 0.052) {
            d.hp = Math.max(0, d.hp - Math.round(b.damage * this.difficultyMult));
            d.invulnTimer = 0.65;
            this.emitSound('hurt');
            if (d.hp <= 0) {
              d.downed = true;
              this.setCallout(d, 'POP-TARTED! NEED REVIVE!');
            }
            this.bullets.splice(i, 1);
            break;
          }
        }
      } else {
        const owner = this.ducks[b.ownerId];
        let consumed = false;
        for (const e of this.enemies) {
          if (e.hp <= 0) continue;
          if (Math.hypot(e.x - b.x, e.y - b.y) < e.radius + b.radius) {
            e.hp -= b.damage;
            e.hitFlash = 1;
            if (e.hp <= 0 && owner) this.onEnemyKilled(e, owner);
            if (b.pierceLeft > 0) {
              b.pierceLeft -= 1;
            } else {
              consumed = true;
              break;
            }
          }
        }
        if (consumed) this.bullets.splice(i, 1);
      }
    }

    // Squad wipe check
    if (Object.values(this.ducks).every((d) => d.downed)) {
      if (this.continuesLeft > 0) {
        this.phaseMode = 'continue_prompt';
        this.phaseTimer = 14;
        this.bannerText = 'CARTS FLIPPED!';
        this.bannerSub = `CONTINUE? (${this.continuesLeft} LEFT)`;
        this.bannerTimer = 2.4;
        this.emitSound('alert', 0.8);
      } else {
        this.phaseMode = 'defeat';
        this.phaseTimer = 2.0;
        this.emitSound('wrong');
      }
      return;
    }

    // Wave clear check
    if (this.spawnedSet.size >= w.spawns.length && this.enemies.length === 0) {
      for (const d of Object.values(this.ducks)) {
        if (!d.downed) this.addScore(d.playerId, w.isBoss ? 1000 : 200);
      }
      if (this.waveIndex + 1 >= WACKY_WAVES.length) {
        this.phaseMode = 'loop_choice';
        this.phaseTimer = 45;
        this.bannerText = `LOOP ${this.loopNum} CONQUERED!`;
        this.bannerSub = 'ENTER LOOP OVERDRIVE OR CHECK OUT WITH VICTORY!';
        this.bannerTimer = 3.0;
        this.emitSound('win');
      } else {
        this.emitSound('clear');
        this.openMutationDraft();
      }
    }
  }

  protected onBotStep(botId: string, _dt: number, pulse: boolean): void {
    const d = this.ducks[botId];
    if (!d || d.downed || this.phaseMode !== 'combat') return;

    const nearest = [...this.enemies].sort((a, b) => Math.hypot(a.x - d.x, a.y - d.y) - Math.hypot(b.x - d.x, b.y - d.y))[0];
    if (nearest) {
      const dx = nearest.x - d.x;
      const dy = nearest.y - d.y;
      const dist = Math.max(0.01, Math.hypot(dx, dy));
      // Circle-strafe nicely!
      if (dist < 0.35) {
        d.moveX = -dx / dist;
        d.moveY = -dy / dist;
      } else {
        d.moveX = (dx / dist) * 0.4 - (dy / dist) * 0.6;
        d.moveY = (dy / dist) * 0.4 + (dx / dist) * 0.6;
      }
      d.aimX = dx / dist;
      d.aimY = dy / dist;
      if (pulse) {
        this.tryFire(d);
        if (dist < 0.22 && d.dashCooldown <= 0) this.tryDash(d);
      }
    } else {
      d.moveX = 0;
      d.moveY = 0;
    }
  }

  protected getPlayerStatText(playerId: string): string {
    const d = this.ducks[playerId];
    return `${d?.kills ?? 0} Weirdos Bonked · ${d?.mutations.pickedHistory.length ?? 0} Mutations`;
  }

  public override getResults(): GameResultsPayload {
    const base = super.getResults();
    base.headline =
      this.phaseMode === 'victory'
        ? `CURSED MALL CONQUERED (LOOP ${this.loopNum}) · ${this.squadKills} Weirdos Bonked!`
        : `CLEANUP ON AISLE ${this.currentWave().stage} · ${this.squadKills} Weirdos Bonked!`;
    return base;
  }

  protected serializeState(): Record<string, unknown> {
    const w = this.currentWave();
    const boss = this.enemies.find((e) => e.kind === 'toaster_boss');
    return {
      loop: this.loopNum,
      stage: w.stage,
      maxStages: 4,
      stageTitle: w.title,
      zoneTitle: w.subtitle,
      phaseMode: this.phaseMode,
      phaseTimer: Number(Math.max(0, this.phaseTimer).toFixed(1)),
      continuesLeft: this.continuesLeft,
      bossesDefeated: this.bossesDefeated,
      bannerText: this.bannerTimer > 0 ? this.bannerText : '',
      bannerSub: this.bannerTimer > 0 ? this.bannerSub : '',
      squadScore: this.squadScore,
      squadKills: this.squadKills,
      boss: boss ? { name: 'MEGA-TOASTER 9000', hp: Math.ceil(boss.hp), maxHp: boss.maxHp, phase: boss.phase } : null,
      players: this.players.map((p) => {
        const d = this.ducks[p.id];
        return {
          playerId: p.id,
          name: p.name,
          color: p.color,
          x: Number(d.x.toFixed(3)),
          y: Number(d.y.toFixed(3)),
          aimX: Number(d.aimX.toFixed(3)),
          aimY: Number(d.aimY.toFixed(3)),
          hp: Math.ceil(d.hp),
          maxHp: d.maxHp,
          downed: d.downed,
          dashing: d.dashTimer > 0,
          honkWave: Number(d.honkWaveTimer.toFixed(2)),
          weapon: d.weapon,
          orbitDucks: d.mutations.orbitDucks,
          discoAura: d.mutations.discoAura,
          kills: d.kills,
          combo: d.combo,
          lastCallout: d.lastCallout,
          upgradeChoices: this.phaseMode === 'upgrade' ? d.upgradeChoices : [],
          pickedUpgradeId: this.phaseMode === 'upgrade' ? d.pickedUpgradeId : null,
          perksCount: d.mutations.pickedHistory.length,
          recentPerks: d.mutations.pickedHistory.slice(-4),
        };
      }),
      enemies: this.enemies.map((e) => ({
        id: e.id,
        kind: e.kind,
        x: Number(e.x.toFixed(3)),
        y: Number(e.y.toFixed(3)),
        hp: Math.ceil(e.hp),
        maxHp: e.maxHp,
        radius: e.radius,
        hitFlash: Number(e.hitFlash.toFixed(2)),
        phase: e.phase,
        mutated: e.mutated,
      })),
      bullets: this.bullets.map((b) => ({
        id: b.id,
        kind: b.kind,
        fromEnemy: b.fromEnemy,
        x: Number(b.x.toFixed(3)),
        y: Number(b.y.toFixed(3)),
        radius: b.radius,
        color: b.color,
      })),
      pizzas: this.pizzas.map((pz) => ({ id: pz.id, x: Number(pz.x.toFixed(3)), y: Number(pz.y.toFixed(3)) })),
    };
  }
}
