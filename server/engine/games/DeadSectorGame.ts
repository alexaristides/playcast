import type { CoopSaveData, CoopSavePlayerSnapshot, GameResultsPayload, PlayerInputPacket } from '../../../shared/types.js';
import { BaseGame, clamp, pickRandom, randRange, safeNumber } from '../BaseGame.js';

export type ShooterWeapon = 'pistol' | 'shotgun' | 'smg' | 'magnum' | 'burst';
export type StageTheme = 'alley' | 'mansion' | 'lab' | 'helipad';
export type EnemyKind = 'walker' | 'runner' | 'spitter' | 'licker' | 'riot' | 'brute' | 'boss';
export type PropKind = 'barrel' | 'medkit' | 'crate_shotgun' | 'crate_smg' | 'crate_magnum' | 'crate_burst';
export type OperativeClassId = 'agent' | 'breacher' | 'medic' | 'sniper';

export interface UpgradeCard {
  id: string;
  title: string;
  desc: string;
  category: 'weapon' | 'offense' | 'defense' | 'tactical';
  accent: string;
  tag: string;
}

interface WeaponSpec {
  damage: number;
  maxAmmo: number;
  cooldown: number;
  spreadRadius: number;
  armorPiercing: boolean;
  maxTargets: number;
  label: string;
}

const WEAPON_SPECS: Record<ShooterWeapon, WeaponSpec> = {
  pistol: { damage: 30, maxAmmo: 12, cooldown: 0.14, spreadRadius: 0.048, armorPiercing: false, maxTargets: 1, label: '9MM PISTOL' },
  shotgun: { damage: 76, maxAmmo: 8, cooldown: 0.4, spreadRadius: 0.15, armorPiercing: true, maxTargets: 3, label: 'COMBAT SHOTGUN' },
  smg: { damage: 20, maxAmmo: 36, cooldown: 0.08, spreadRadius: 0.062, armorPiercing: false, maxTargets: 1, label: 'TACTICAL SMG' },
  magnum: { damage: 122, maxAmmo: 6, cooldown: 0.45, spreadRadius: 0.052, armorPiercing: true, maxTargets: 2, label: 'MAGNUM .44' },
  burst: { damage: 56, maxAmmo: 24, cooldown: 0.22, spreadRadius: 0.055, armorPiercing: true, maxTargets: 1, label: 'PULSE RIFLE' },
};

export const OPERATIVE_CLASSES: Record<
  OperativeClassId,
  { id: OperativeClassId; name: string; subtitle: string; startWeapon: ShooterWeapon | null; perkSummary: string }
> = {
  agent: {
    id: 'agent',
    name: 'Tactical Agent',
    subtitle: 'Fast Reload + Balanced',
    startWeapon: null,
    perkSummary: '+25% Reload Speed & +15% Damage',
  },
  breacher: {
    id: 'breacher',
    name: 'Breacher',
    subtitle: 'Shotgun + Heavy Armor',
    startWeapon: 'shotgun',
    perkSummary: 'Starts with Shotgun & 120 Max HP',
  },
  medic: {
    id: 'medic',
    name: 'Field Medic',
    subtitle: 'Shield + Squad Heals',
    startWeapon: 'smg',
    perkSummary: 'Starts with SMG, Auto-Shield & 1-Shot Revive',
  },
  sniper: {
    id: 'sniper',
    name: 'Sharpshooter',
    subtitle: 'Magnum + Lethal Crits',
    startWeapon: 'magnum',
    perkSummary: 'Starts with Magnum & +40% Headshot Crit',
  },
};

interface PlayerUpgrades {
  damageMult: number;
  critBonus: number;
  reloadSpeedMult: number;
  magMult: number;
  aimAssistBonus: number;
  coverHeal: number;
  vampiricHeal: number;
  blastRounds: boolean;
  blastEvery: number;
  fieldMedic: boolean;
  adrenaline: boolean;
  maxShieldsPerWave: number;
  weaponLevels: Record<ShooterWeapon, number>;
  pickedHistory: string[];
}

interface ShooterPlayerState {
  playerId: string;
  classId: OperativeClassId;
  aimX: number;
  aimY: number;
  hp: number;
  maxHp: number;
  shields: number;
  downed: boolean;
  reviveProgress: number;
  inCover: boolean;
  coverBlend: number;
  activeWeapon: ShooterWeapon;
  primaryWeapon: ShooterWeapon | null;
  ammoByWeapon: Record<ShooterWeapon, number>;
  reloading: boolean;
  reloadTimer: number;
  reloadTotal: number;
  fireCooldown: number;
  muzzleFlash: number;
  damageFlash: number;
  healFlash: number;
  shieldFlash: number;
  recoil: number;
  kills: number;
  headshots: number;
  shotsFired: number;
  shotsHit: number;
  hitCounterForBlast: number;
  combo: number;
  comboTimer: number;
  maxCombo: number;
  revives: number;
  lastCallout: string;
  calloutTimer: number;
  upgrades: PlayerUpgrades;
  upgradeChoices: UpgradeCard[];
  pickedUpgradeId: string | null;
}

interface EnemyEntity {
  id: number;
  kind: EnemyKind;
  x: number;
  y: number;
  vx: number;
  depth: number;
  targetDepth: number;
  hp: number;
  maxHp: number;
  armorBroken: boolean;
  attackTimer: number;
  attackCharge: number;
  attackChargeDur: number;
  targetPlayerId: string;
  hitFlash: number;
  staggerTimer: number;
  phase: number;
  mutated: boolean;
  swaySeed: number;
  dyingTimer: number;
}

interface WorldProp {
  id: number;
  kind: PropKind;
  x: number;
  y: number;
  depth: number;
  active: boolean;
  explodeTimer: number;
}

interface EnemyProjectile {
  id: number;
  kind: 'acid' | 'rocket';
  fromX: number;
  fromY: number;
  targetPlayerId: string;
  targetX: number;
  targetY: number;
  progress: number;
  speed: number;
  damage: number;
  hp: number;
}

interface ShotTracer {
  id: number;
  playerId: string;
  color: string;
  x: number;
  y: number;
  hit: boolean;
  crit: boolean;
  blast: boolean;
  weapon: ShooterWeapon;
  life: number;
}

interface EncounterDef {
  stage: number;
  stageTitle: string;
  zoneTitle: string;
  theme: StageTheme;
  isBoss?: boolean;
  spawns: Array<{ kind: EnemyKind; delay: number; x?: number }>;
  props: Array<{ kind: PropKind; x: number; y: number; depth: number }>;
}

const CAMPAIGN_ENCOUNTERS: EncounterDef[] = [
  {
    stage: 1,
    stageTitle: 'STAGE 1 · RACCOON ALLEY',
    zoneTitle: 'MIDNIGHT BARRICADE',
    theme: 'alley',
    spawns: [
      { kind: 'walker', delay: 0.4, x: -0.42 },
      { kind: 'walker', delay: 1.0, x: 0.36 },
      { kind: 'walker', delay: 2.0, x: 0.02 },
      { kind: 'spitter', delay: 3.2, x: -0.52 },
      { kind: 'walker', delay: 4.5, x: 0.48 },
      { kind: 'runner', delay: 5.8, x: -0.15 },
    ],
    props: [
      { kind: 'barrel', x: -0.34, y: 0.28, depth: 0.52 },
      { kind: 'crate_shotgun', x: 0.62, y: 0.34, depth: 0.56 },
    ],
  },
  {
    stage: 1,
    stageTitle: 'STAGE 1 · RACCOON ALLEY',
    zoneTitle: 'POLICE COURTYARD',
    theme: 'alley',
    spawns: [
      { kind: 'runner', delay: 0.5, x: 0.38 },
      { kind: 'walker', delay: 1.1, x: -0.45 },
      { kind: 'riot', delay: 2.1, x: 0.04 },
      { kind: 'spitter', delay: 3.3, x: 0.54 },
      { kind: 'walker', delay: 4.3, x: -0.22 },
      { kind: 'runner', delay: 5.5, x: -0.5 },
      { kind: 'riot', delay: 6.8, x: 0.25 },
    ],
    props: [
      { kind: 'barrel', x: 0.28, y: 0.29, depth: 0.55 },
      { kind: 'medkit', x: -0.64, y: 0.32, depth: 0.6 },
    ],
  },
  {
    stage: 2,
    stageTitle: 'STAGE 2 · SPENCER MANSION',
    zoneTitle: 'GRAND FOYER',
    theme: 'mansion',
    spawns: [
      { kind: 'walker', delay: 0.4, x: -0.36 },
      { kind: 'licker', delay: 1.3, x: 0.22 },
      { kind: 'runner', delay: 2.2, x: 0.44 },
      { kind: 'licker', delay: 3.4, x: -0.48 },
      { kind: 'spitter', delay: 4.6, x: 0.05 },
      { kind: 'runner', delay: 5.8, x: -0.2 },
      { kind: 'walker', delay: 6.7, x: 0.52 },
    ],
    props: [
      { kind: 'crate_smg', x: -0.6, y: 0.33, depth: 0.56 },
      { kind: 'barrel', x: 0.0, y: 0.26, depth: 0.48 },
    ],
  },
  {
    stage: 2,
    stageTitle: 'STAGE 2 · SPENCER MANSION',
    zoneTitle: 'EAST GALLERY AMBUSH',
    theme: 'mansion',
    spawns: [
      { kind: 'brute', delay: 0.5, x: 0.0 },
      { kind: 'runner', delay: 1.5, x: -0.48 },
      { kind: 'spitter', delay: 2.6, x: 0.52 },
      { kind: 'licker', delay: 3.8, x: -0.18 },
      { kind: 'riot', delay: 5.0, x: 0.32 },
      { kind: 'runner', delay: 6.2, x: -0.4 },
      { kind: 'walker', delay: 7.2, x: 0.48 },
    ],
    props: [
      { kind: 'barrel', x: -0.25, y: 0.28, depth: 0.52 },
      { kind: 'medkit', x: 0.62, y: 0.32, depth: 0.58 },
      { kind: 'crate_burst', x: -0.62, y: 0.35, depth: 0.62 },
    ],
  },
  {
    stage: 3,
    stageTitle: 'STAGE 3 · UMBRELLA LAB',
    zoneTitle: 'CONTAINMENT WING',
    theme: 'lab',
    spawns: [
      { kind: 'spitter', delay: 0.4, x: -0.46 },
      { kind: 'licker', delay: 1.2, x: 0.32 },
      { kind: 'riot', delay: 2.2, x: -0.1 },
      { kind: 'spitter', delay: 3.3, x: 0.52 },
      { kind: 'runner', delay: 4.3, x: -0.52 },
      { kind: 'brute', delay: 5.4, x: 0.16 },
      { kind: 'licker', delay: 6.8, x: -0.34 },
    ],
    props: [
      { kind: 'crate_magnum', x: 0.62, y: 0.33, depth: 0.55 },
      { kind: 'barrel', x: -0.28, y: 0.28, depth: 0.5 },
      { kind: 'barrel', x: 0.36, y: 0.27, depth: 0.48 },
    ],
  },
  {
    stage: 3,
    stageTitle: 'STAGE 3 · UMBRELLA LAB',
    zoneTitle: 'REACTOR CATWALK',
    theme: 'lab',
    spawns: [
      { kind: 'riot', delay: 0.4, x: -0.35 },
      { kind: 'riot', delay: 1.1, x: 0.35 },
      { kind: 'runner', delay: 2.1, x: 0.0 },
      { kind: 'spitter', delay: 3.1, x: -0.56 },
      { kind: 'brute', delay: 4.3, x: 0.12 },
      { kind: 'licker', delay: 5.6, x: 0.45 },
      { kind: 'runner', delay: 6.6, x: -0.42 },
      { kind: 'spitter', delay: 7.5, x: 0.48 },
    ],
    props: [
      { kind: 'crate_smg', x: -0.62, y: 0.34, depth: 0.58 },
      { kind: 'medkit', x: 0.62, y: 0.33, depth: 0.58 },
      { kind: 'barrel', x: 0.02, y: 0.28, depth: 0.54 },
    ],
  },
  {
    stage: 4,
    stageTitle: 'STAGE 4 · HELIPAD EVAC',
    zoneTitle: 'ROOFTOP PERIMETER',
    theme: 'helipad',
    spawns: [
      { kind: 'runner', delay: 0.4, x: -0.46 },
      { kind: 'runner', delay: 1.0, x: 0.46 },
      { kind: 'spitter', delay: 1.9, x: -0.22 },
      { kind: 'brute', delay: 2.9, x: 0.24 },
      { kind: 'licker', delay: 4.2, x: -0.05 },
      { kind: 'riot', delay: 5.3, x: -0.42 },
      { kind: 'spitter', delay: 6.3, x: 0.52 },
    ],
    props: [
      { kind: 'crate_shotgun', x: -0.64, y: 0.34, depth: 0.58 },
      { kind: 'crate_magnum', x: 0.64, y: 0.34, depth: 0.58 },
      { kind: 'medkit', x: 0.0, y: 0.34, depth: 0.55 },
      { kind: 'barrel', x: -0.26, y: 0.26, depth: 0.48 },
    ],
  },
  {
    stage: 4,
    stageTitle: 'STAGE 4 · HELIPAD EVAC',
    zoneTitle: 'BOSS: BIO-TYRANT OMEGA',
    theme: 'helipad',
    isBoss: true,
    spawns: [
      { kind: 'boss', delay: 0.5, x: 0.0 },
      { kind: 'walker', delay: 4.5, x: -0.52 },
      { kind: 'runner', delay: 8.5, x: 0.52 },
    ],
    props: [
      { kind: 'barrel', x: -0.48, y: 0.27, depth: 0.5 },
      { kind: 'barrel', x: 0.48, y: 0.27, depth: 0.5 },
      { kind: 'crate_magnum', x: -0.64, y: 0.35, depth: 0.6 },
      { kind: 'crate_smg', x: 0.64, y: 0.35, depth: 0.6 },
      { kind: 'medkit', x: 0.0, y: 0.36, depth: 0.62 },
    ],
  },
];

export function enemyGeometry(kind: EnemyKind, depth: number): { scale: number; bodyR: number; headDy: number; headR: number } {
  const scale = 0.44 + clamp(depth, 0, 1) * 0.86;
  if (kind === 'boss') {
    return { scale: scale * 1.25, bodyR: 0.22 * scale, headDy: -0.17 * scale, headR: 0.095 * scale };
  }
  if (kind === 'brute') {
    return { scale: scale * 1.1, bodyR: 0.155 * scale, headDy: -0.135 * scale, headR: 0.068 * scale };
  }
  if (kind === 'licker') {
    return { scale, bodyR: 0.115 * scale, headDy: -0.025 * scale, headR: 0.06 * scale };
  }
  return { scale, bodyR: 0.125 * scale, headDy: -0.125 * scale, headR: 0.062 * scale };
}

export class DeadSectorGame extends BaseGame {
  private shooters: Record<string, ShooterPlayerState> = {};
  private enemies: EnemyEntity[] = [];
  private props: WorldProp[] = [];
  private projectiles: EnemyProjectile[] = [];
  private tracers: ShotTracer[] = [];

  private loopNum = 1;
  private encounterIndex = 0;
  private encounterElapsed = 0;
  private spawnedIndices = new Set<number>();
  private entitySeq = 0;
  private tracerSeq = 0;

  private phaseMode: 'combat' | 'upgrade' | 'transition' | 'loop_choice' | 'continue_prompt' | 'victory' | 'defeat' = 'combat';
  private phaseTimer = 0;
  private transitionTotal = 2.4;
  private bannerText = 'ACTION!';
  private bannerSub = 'CLEAR THE SECTOR';
  private bannerTimer = 2.2;
  private bossReinforceTimer = 11;
  private bossSupplyTimer = 15;
  private squadKills = 0;
  private squadScore = 0;
  private bossesDefeated = 0;
  private continuesLeft = 2;
  private difficultyMult = 1.0;
  private playerScale = 1.0;

  protected onInit(): void {
    // Co-Op runs are meant for long sofa sessions (2–3 hours!) unless a test passes durationOverride.
    if (!this.options.durationOverride) {
      this.duration = 14400; // 4-hour safety cap; ends on Extract Victory or Defeat!
    }
    const count = Math.max(1, this.players.length);
    this.playerScale = count === 1 ? 1.0 : count === 2 ? 1.38 : count === 3 ? 1.72 : 2.05;
    this.difficultyMult = this.options.difficulty === 'hardcore' ? 1.3 : 1.0;

    const saved = this.options.savedState;
    if (saved && saved.version === 1 && saved.gameId === 'deadsector') {
      this.restoreFromSave(saved);
      return;
    }

    const startStage = clamp(Math.floor(this.options.startStage ?? 1), 1, 4);
    const startIdx = CAMPAIGN_ENCOUNTERS.findIndex((e) => e.stage === startStage);
    this.encounterIndex = startIdx >= 0 ? startIdx : 0;

    for (const p of this.players) {
      this.shooters[p.id] = this.createInitialShooter(p.id, 'agent');
      this.playerStatus[p.id] = 'HP 100 · PISTOL 12/12';
    }

    this.loadEncounter(this.encounterIndex, false);
  }

  public override exportSaveData(): CoopSaveData | null {
    if (this.phaseMode === 'victory' || this.phaseMode === 'defeat') return null;
    const enc = this.currentEncounter();
    const savePhase: CoopSaveData['phaseMode'] =
      this.phaseMode === 'upgrade' ? 'upgrade' : this.phaseMode === 'loop_choice' ? 'loop_choice' : 'combat';

    // If saving during a transition between encounters, advance encounterIndex so resume starts in the new zone cleanly!
    const nextIdx =
      this.phaseMode === 'transition'
        ? Math.min(CAMPAIGN_ENCOUNTERS.length - 1, this.encounterIndex + 1)
        : this.encounterIndex;

    return {
      version: 1,
      gameId: 'deadsector',
      savedAt: Date.now(),
      loopNum: this.loopNum,
      stage: CAMPAIGN_ENCOUNTERS[nextIdx]?.stage ?? enc.stage,
      encounterIndex: nextIdx,
      continuesLeft: this.continuesLeft,
      elapsed: Math.floor(this.elapsed),
      difficulty: this.difficultyMult > 1.1 ? 'hardcore' : 'normal',
      squadScore: this.squadScore,
      squadKills: this.squadKills,
      bossesDefeated: this.bossesDefeated,
      phaseMode: savePhase,
      players: this.players.map((p) => {
        const s = this.shooters[p.id];
        return {
          name: p.name,
          score: this.scores[p.id] ?? 0,
          hp: s ? Math.max(1, Math.round(s.hp)) : 100,
          maxHp: s?.maxHp ?? 100,
          kills: s?.kills ?? 0,
          revives: s?.revives ?? 0,
          data: s
            ? {
                classId: s.classId,
                shields: s.shields,
                activeWeapon: s.activeWeapon,
                primaryWeapon: s.primaryWeapon,
                headshots: s.headshots,
                shotsFired: s.shotsFired,
                shotsHit: s.shotsHit,
                maxCombo: s.maxCombo,
                upgrades: {
                  ...s.upgrades,
                  weaponLevels: { ...s.upgrades.weaponLevels },
                  pickedHistory: [...s.upgrades.pickedHistory],
                },
              }
            : {},
        };
      }),
    };
  }

  private restoreFromSave(save: CoopSaveData): void {
    this.loopNum = clamp(Math.floor(safeNumber(save.loopNum, 1)), 1, 99);
    this.encounterIndex = clamp(Math.floor(safeNumber(save.encounterIndex, 0)), 0, CAMPAIGN_ENCOUNTERS.length - 1);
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

    const validWeapons: ShooterWeapon[] = ['pistol', 'shotgun', 'smg', 'magnum', 'burst'];
    this.players.forEach((p, idx) => {
      const sp = pickSavedForPlayer(p.name, idx);
      const rawData = (sp?.data && typeof sp.data === 'object' ? sp.data : {}) as Record<string, unknown>;
      const rawClass = typeof rawData.classId === 'string' && rawData.classId in OPERATIVE_CLASSES ? (rawData.classId as OperativeClassId) : 'agent';
      const s = this.createInitialShooter(p.id, rawClass);

      if (sp) {
        this.scores[p.id] = Math.max(0, Math.round(safeNumber(sp.score, 0)));
        s.maxHp = clamp(Math.round(safeNumber(sp.maxHp, s.maxHp)), 80, 400);
        // Never resume dead/downed — guarantee at least 50% HP on load!
        s.hp = clamp(Math.round(safeNumber(sp.hp, s.maxHp)), Math.round(s.maxHp * 0.5), s.maxHp);
        s.kills = Math.max(0, Math.round(safeNumber(sp.kills, 0)));
        s.revives = Math.max(0, Math.round(safeNumber(sp.revives, 0)));
        s.headshots = Math.max(0, Math.round(safeNumber(rawData.headshots, 0)));
        s.shotsFired = Math.max(0, Math.round(safeNumber(rawData.shotsFired, 0)));
        s.shotsHit = Math.max(0, Math.round(safeNumber(rawData.shotsHit, 0)));
        s.maxCombo = Math.max(0, Math.round(safeNumber(rawData.maxCombo, 0)));

        const prim = rawData.primaryWeapon;
        if (typeof prim === 'string' && validWeapons.includes(prim as ShooterWeapon) && prim !== 'pistol') {
          s.primaryWeapon = prim as ShooterWeapon;
        }
        const act = rawData.activeWeapon;
        if (typeof act === 'string' && validWeapons.includes(act as ShooterWeapon)) {
          s.activeWeapon = act === 'pistol' || act === s.primaryWeapon ? (act as ShooterWeapon) : s.primaryWeapon ?? 'pistol';
        }

        const upg = (rawData.upgrades && typeof rawData.upgrades === 'object' ? rawData.upgrades : null) as Record<string, unknown> | null;
        if (upg) {
          s.upgrades.damageMult = clamp(safeNumber(upg.damageMult, s.upgrades.damageMult), 0.8, 5);
          s.upgrades.critBonus = clamp(safeNumber(upg.critBonus, s.upgrades.critBonus), 0, 4);
          s.upgrades.reloadSpeedMult = clamp(safeNumber(upg.reloadSpeedMult, s.upgrades.reloadSpeedMult), 0.8, 4);
          s.upgrades.magMult = clamp(safeNumber(upg.magMult, s.upgrades.magMult), 1, 4);
          s.upgrades.aimAssistBonus = clamp(safeNumber(upg.aimAssistBonus, s.upgrades.aimAssistBonus), 0, 0.12);
          s.upgrades.coverHeal = clamp(Math.round(safeNumber(upg.coverHeal, 0)), 0, 60);
          s.upgrades.vampiricHeal = clamp(Math.round(safeNumber(upg.vampiricHeal, 0)), 0, 60);
          s.upgrades.blastRounds = Boolean(upg.blastRounds);
          s.upgrades.fieldMedic = Boolean(upg.fieldMedic);
          s.upgrades.adrenaline = Boolean(upg.adrenaline);
          s.upgrades.maxShieldsPerWave = clamp(Math.round(safeNumber(upg.maxShieldsPerWave, 0)), 0, 5);
          if (upg.weaponLevels && typeof upg.weaponLevels === 'object') {
            const wl = upg.weaponLevels as Record<string, unknown>;
            for (const w of validWeapons) {
              s.upgrades.weaponLevels[w] = clamp(Math.round(safeNumber(wl[w], 1)), 1, 8);
            }
          }
          if (Array.isArray(upg.pickedHistory)) {
            s.upgrades.pickedHistory = upg.pickedHistory.filter((x): x is string => typeof x === 'string').slice(-32);
          }
        }
        s.shields = clamp(Math.round(safeNumber(rawData.shields, s.upgrades.maxShieldsPerWave)), 0, Math.max(1, s.upgrades.maxShieldsPerWave));
        this.refillAllAmmo(s);
      } else if (this.loopNum > 1 || this.encounterIndex >= 2) {
        // Fair catch-up kit if a new friend joins a late-game saved run!
        const bonusTiers = (this.loopNum - 1) * 2 + Math.floor(this.encounterIndex / 2);
        s.maxHp += Math.min(90, bonusTiers * 15);
        s.hp = s.maxHp;
        s.upgrades.damageMult = Number((1.15 + bonusTiers * 0.15).toFixed(2));
        s.primaryWeapon = 'shotgun';
        s.activeWeapon = 'shotgun';
        this.refillAllAmmo(s);
      }

      this.shooters[p.id] = s;
      this.playerStatus[p.id] = `HP ${s.hp} · ${s.activeWeapon.toUpperCase()}`;
    });

    this.loadEncounter(this.encounterIndex, false);
    if (save.phaseMode === 'upgrade') {
      this.openUpgradeDraft();
      this.bannerText = 'SAVED RUN RESUMED!';
      this.bannerSub = `LOOP ${this.loopNum} · FINISH YOUR ARMORY DRAFT!`;
      this.bannerTimer = 2.6;
    } else if (save.phaseMode === 'loop_choice') {
      this.phaseMode = 'loop_choice';
      this.phaseTimer = 45;
      this.bannerText = `LOOP ${this.loopNum} RESUMED!`;
      this.bannerSub = 'CHOOSE: PUSH TO NEXT LOOP OR EXTRACT!';
      this.bannerTimer = 2.8;
    } else {
      this.bannerText = 'SAVED RUN RESUMED!';
      this.bannerSub = `LOOP ${this.loopNum} · ${this.currentEncounter().stageTitle}`;
      this.bannerTimer = 2.6;
    }
  }

  private createInitialShooter(playerId: string, classId: OperativeClassId): ShooterPlayerState {
    const baseUpgrades: PlayerUpgrades = {
      damageMult: classId === 'agent' ? 1.15 : 1.0,
      critBonus: classId === 'sniper' ? 0.45 : 0,
      reloadSpeedMult: classId === 'agent' ? 1.25 : 1.0,
      magMult: 1.0,
      aimAssistBonus: classId === 'sniper' ? 0.018 : 0,
      coverHeal: 0,
      vampiricHeal: 0,
      blastRounds: false,
      blastEvery: 5,
      fieldMedic: classId === 'medic',
      adrenaline: false,
      maxShieldsPerWave: classId === 'medic' ? 1 : 0,
      weaponLevels: { pistol: 1, shotgun: 1, smg: 1, magnum: 1, burst: 1 },
      pickedHistory: [],
    };
    const cls = OPERATIVE_CLASSES[classId];
    const maxHp = classId === 'breacher' ? 120 : 100;
    const primary = cls.startWeapon;
    const active: ShooterWeapon = primary ?? 'pistol';

    const ammoByWeapon: Record<ShooterWeapon, number> = {
      pistol: WEAPON_SPECS.pistol.maxAmmo,
      shotgun: WEAPON_SPECS.shotgun.maxAmmo,
      smg: WEAPON_SPECS.smg.maxAmmo,
      magnum: WEAPON_SPECS.magnum.maxAmmo,
      burst: WEAPON_SPECS.burst.maxAmmo,
    };

    return {
      playerId,
      classId,
      aimX: 0,
      aimY: -0.05,
      hp: maxHp,
      maxHp,
      shields: baseUpgrades.maxShieldsPerWave,
      downed: false,
      reviveProgress: 0,
      inCover: false,
      coverBlend: 0,
      activeWeapon: active,
      primaryWeapon: primary,
      ammoByWeapon,
      reloading: false,
      reloadTimer: 0,
      reloadTotal: 0.55,
      fireCooldown: 0,
      muzzleFlash: 0,
      damageFlash: 0,
      healFlash: 0,
      shieldFlash: 0,
      recoil: 0,
      kills: 0,
      headshots: 0,
      shotsFired: 0,
      shotsHit: 0,
      hitCounterForBlast: 0,
      combo: 0,
      comboTimer: 0,
      maxCombo: 0,
      revives: 0,
      lastCallout: '',
      calloutTimer: 0,
      upgrades: baseUpgrades,
      upgradeChoices: [],
      pickedUpgradeId: null,
    };
  }

  /** Allow players to pick their starting Operative Class during the how-to-play intro screen! */
  public selectClass(playerId: string, classId: OperativeClassId): boolean {
    if (this.phase !== 'intro') return false;
    if (!(classId in OPERATIVE_CLASSES) || !this.shooters[playerId]) return false;
    this.shooters[playerId] = this.createInitialShooter(playerId, classId);
    this.emitSound('pop', 1.15);
    return true;
  }

  /** Host/VIP progression controls callable from TV buttons OR VIP Phone! */
  public handleCoopAction(action: string): boolean {
    if (this.phase !== 'playing') return false;
    if (action === 'skip_upgrades' && this.phaseMode === 'upgrade') {
      this.finalizeUpgradeDraft();
      return true;
    }
    if (action === 'use_continue' && this.phaseMode === 'continue_prompt' && this.continuesLeft > 0) {
      this.continuesLeft -= 1;
      for (const s of Object.values(this.shooters)) {
        s.downed = false;
        s.hp = s.maxHp;
        s.shields = s.upgrades.maxShieldsPerWave;
        s.reviveProgress = 0;
        s.combo = 0;
        s.comboTimer = 0;
        s.healFlash = 1;
        this.refillAllAmmo(s);
      }
      this.loadEncounter(this.encounterIndex, false);
      this.bannerText = 'TACTICAL DROP!';
      this.bannerSub = `SQUAD REDEPLOYED · ${this.continuesLeft} CONTINUE${this.continuesLeft === 1 ? '' : 'S'} LEFT`;
      this.bannerTimer = 2.6;
      this.emitSound('go');
      return true;
    }
    if (action === 'decline_continue' && this.phaseMode === 'continue_prompt') {
      this.phaseMode = 'defeat';
      this.phaseTimer = 1.6;
      this.bannerText = 'MISSION OVER';
      this.bannerSub = `REACHED LOOP ${this.loopNum} · ${this.currentEncounter().stageTitle}`;
      this.bannerTimer = 2.0;
      this.emitSound('wrong');
      return true;
    }
    if (action === 'next_loop' && this.phaseMode === 'loop_choice') {
      this.loopNum += 1;
      this.continuesLeft = Math.min(3, this.continuesLeft + 1);
      for (const s of Object.values(this.shooters)) {
        s.downed = false;
        s.hp = s.maxHp;
        s.shields = s.upgrades.maxShieldsPerWave;
        s.healFlash = 1;
        this.refillAllAmmo(s);
      }
      this.loadEncounter(0, false);
      this.bannerText = `LOOP ${this.loopNum} · OVERDRIVE!`;
      this.bannerSub = 'MUTATED HORDE · KEEP ALL UPGRADES · +1 CONTINUE!';
      this.bannerTimer = 3.0;
      this.emitSound('boss_roar', 1.1);
      return true;
    }
    if (action === 'extract_win' && this.phaseMode === 'loop_choice') {
      this.phaseMode = 'victory';
      this.phaseTimer = 1.8;
      this.bannerText = 'EXTRACTION COMPLETE!';
      this.bannerSub = `LOOP ${this.loopNum} CLEARED · ${this.squadKills} HOSTILES ELIMINATED`;
      this.bannerTimer = 2.5;
      this.emitSound('win');
      return true;
    }
    return false;
  }

  private maxAmmoFor(s: ShooterPlayerState, w: ShooterWeapon): number {
    const spec = WEAPON_SPECS[w];
    const lvlBonus = 1 + (s.upgrades.weaponLevels[w] - 1) * 0.2;
    return Math.max(4, Math.round(spec.maxAmmo * s.upgrades.magMult * lvlBonus));
  }

  private refillAllAmmo(s: ShooterPlayerState): void {
    for (const w of Object.keys(WEAPON_SPECS) as ShooterWeapon[]) {
      s.ammoByWeapon[w] = this.maxAmmoFor(s, w);
    }
    s.reloading = false;
    s.reloadTimer = 0;
  }

  private currentEncounter(): EncounterDef {
    return CAMPAIGN_ENCOUNTERS[clamp(this.encounterIndex, 0, CAMPAIGN_ENCOUNTERS.length - 1)];
  }

  private loopMultiplier(): number {
    return 1 + (this.loopNum - 1) * 0.3;
  }

  private loadEncounter(index: number, healedBetweenStages: boolean): void {
    const enc = CAMPAIGN_ENCOUNTERS[index];
    this.encounterIndex = index;
    this.encounterElapsed = 0;
    this.spawnedIndices.clear();
    this.enemies = [];
    this.projectiles = [];
    this.props = enc.props.map((pr) => ({
      id: ++this.entitySeq,
      kind: pr.kind,
      x: pr.x,
      y: pr.y,
      depth: pr.depth,
      active: true,
      explodeTimer: 0,
    }));
    this.phaseMode = 'combat';
    this.bannerText = enc.isBoss
      ? this.loopNum > 1
        ? `LOOP ${this.loopNum} BOSS: APEX TYRANT!`
        : 'WARNING! BOSS AHEAD!'
      : 'ACTION!';
    this.bannerSub = `LOOP ${this.loopNum} · ${enc.stageTitle} — ${enc.zoneTitle}`;
    this.bannerTimer = enc.isBoss ? 2.8 : 2.1;
    this.bossReinforceTimer = Math.max(6, 11 - (this.loopNum - 1) * 1.2);
    this.bossSupplyTimer = 14;

    for (const s of Object.values(this.shooters)) {
      // Refresh tactical wave shield at the start of every zone!
      s.shields = s.upgrades.maxShieldsPerWave;
      if (healedBetweenStages) {
        if (s.downed) {
          s.downed = false;
          s.hp = Math.round(s.maxHp * 0.55);
          s.reviveProgress = 0;
        } else {
          s.hp = Math.min(s.maxHp, s.hp + 25);
        }
        s.healFlash = 0.8;
      }
    }

    this.hudMessage = `LOOP ${this.loopNum} · ${enc.stageTitle} · ${enc.zoneTitle}`;
    if (enc.isBoss) {
      this.emitSound('boss_roar');
    }
  }

  private buildUpgradeDraftForPlayer(s: ShooterPlayerState): UpgradeCard[] {
    const weaponCards: UpgradeCard[] = [];
    const weaponMeta: Array<{ id: ShooterWeapon; title: string; unlockDesc: string; upgDesc: string; accent: string }> = [
      { id: 'shotgun', title: 'Combat Shotgun', unlockDesc: 'Wide 3-target scatter blast & heavy knockback!', upgDesc: '+25% Shotgun damage, bigger spread & +2 shells!', accent: '#FB923C' },
      { id: 'smg', title: 'Tactical SMG', unlockDesc: 'Hold trigger for rapid full-auto bullet storm!', upgDesc: '+25% SMG damage & expanded high-cap drum mag!', accent: '#22D3EE' },
      { id: 'magnum', title: 'Magnum .44', unlockDesc: 'Armor-piercing cannon built to shred bosses!', upgDesc: '+30% Magnum damage & piercing boss crits!', accent: '#FACC15' },
      { id: 'burst', title: 'Pulse Rifle', unlockDesc: 'Precision armor-piercing rifle with tight crits!', upgDesc: '+28% Pulse Rifle damage & +5 round magazine!', accent: '#A855F7' },
    ];

    for (const wm of weaponMeta) {
      const owned = s.primaryWeapon === wm.id;
      const lvl = s.upgrades.weaponLevels[wm.id];
      weaponCards.push({
        id: `weapon:${wm.id}`,
        title: owned ? `${wm.title} Lv.${lvl + 1}` : `Equip ${wm.title}`,
        desc: owned ? wm.upgDesc : wm.unlockDesc,
        category: 'weapon',
        accent: wm.accent,
        tag: owned ? `UPGRADE LV.${lvl + 1}` : 'WEAPON',
      });
    }

    const perkPool: UpgradeCard[] = [
      { id: 'perk:hollow_point', title: 'Hollow-Point Rounds', desc: '+25% damage on ALL weapons & crits!', category: 'offense', accent: '#EF4444', tag: 'DAMAGE' },
      { id: 'perk:eagle_eye', title: 'Eagle Eye Optics', desc: '+35% headshot/weakspot crit damage & wider lock!', category: 'offense', accent: '#F59E0B', tag: 'CRIT' },
      { id: 'perk:sleight_hand', title: 'Sleight of Hand', desc: '35% faster reloads + reloading in Cover heals +8 HP!', category: 'tactical', accent: '#38BDF8', tag: 'COVER' },
      { id: 'perk:ext_mags', title: 'Extended Mags', desc: '+35% ammo capacity on all weapons & instant refill!', category: 'tactical', accent: '#06B6D4', tag: 'AMMO' },
      { id: 'perk:kevlar', title: 'Kevlar Vest', desc: '+30 Max HP & instant +45 HP field heal!', category: 'defense', accent: '#10B981', tag: 'HEALTH' },
      { id: 'perk:vampiric', title: 'Vampiric Crits', desc: 'Every headshot kill restores +8 HP instantly!', category: 'defense', accent: '#EC4899', tag: 'LEECH' },
      { id: 'perk:adrenaline', title: 'Adrenaline Combo', desc: '5x+ Combo boosts fire rate & points by +35%!', category: 'offense', accent: '#F97316', tag: 'COMBO' },
      { id: 'perk:wave_shield', title: 'Aegis Shield', desc: '+1 Auto-Shield every zone that blocks a hit out of cover!', category: 'defense', accent: '#60A5FA', tag: 'SHIELD' },
    ];
    if (!s.upgrades.blastRounds) {
      perkPool.push({
        id: 'perk:blast_rounds',
        title: 'Explosive Rounds',
        desc: 'Every 5th hit triggers an AoE shockwave blast!',
        category: 'offense',
        accent: '#FB7185',
        tag: 'EXPLOSIVE',
      });
    }
    if (!s.upgrades.fieldMedic) {
      perkPool.push({
        id: 'perk:field_medic',
        title: 'Field Medic Kit',
        desc: 'Revive allies in 1 shot & Medkits heal +55 HP!',
        category: 'tactical',
        accent: '#34D399',
        tag: 'CO-OP',
      });
    }

    // Curate 3 crisp distinct cards: 1 Weapon card + 2 different Perk cards!
    const pickedWeapon = pickRandom(weaponCards);
    const shuffledPerks = [...perkPool].sort(() => Math.random() - 0.5);
    return [pickedWeapon, shuffledPerks[0], shuffledPerks[1]].filter(Boolean);
  }

  private applyUpgradeToPlayer(s: ShooterPlayerState, upgradeId: string): boolean {
    if (s.pickedUpgradeId) return false;
    const card = s.upgradeChoices.find((c) => c.id === upgradeId) ?? s.upgradeChoices[0];
    if (!card) return false;

    s.pickedUpgradeId = card.id;
    s.upgrades.pickedHistory.push(card.title);

    if (card.id.startsWith('weapon:')) {
      const w = card.id.slice('weapon:'.length) as ShooterWeapon;
      if (s.primaryWeapon === w) {
        s.upgrades.weaponLevels[w] += 1;
      } else {
        s.primaryWeapon = w;
      }
      s.activeWeapon = w;
      s.ammoByWeapon[w] = this.maxAmmoFor(s, w);
      s.reloading = false;
    } else if (card.id === 'perk:hollow_point') {
      s.upgrades.damageMult = Number((s.upgrades.damageMult + 0.25).toFixed(2));
    } else if (card.id === 'perk:eagle_eye') {
      s.upgrades.critBonus = Number((s.upgrades.critBonus + 0.35).toFixed(2));
      s.upgrades.aimAssistBonus = Number((s.upgrades.aimAssistBonus + 0.015).toFixed(3));
    } else if (card.id === 'perk:sleight_hand') {
      s.upgrades.reloadSpeedMult = Number((s.upgrades.reloadSpeedMult + 0.35).toFixed(2));
      s.upgrades.coverHeal += 8;
    } else if (card.id === 'perk:ext_mags') {
      s.upgrades.magMult = Number((s.upgrades.magMult + 0.35).toFixed(2));
      this.refillAllAmmo(s);
    } else if (card.id === 'perk:kevlar') {
      s.maxHp += 30;
      s.hp = Math.min(s.maxHp, s.hp + 45);
      s.downed = false;
      s.healFlash = 1;
    } else if (card.id === 'perk:vampiric') {
      s.upgrades.vampiricHeal += 8;
    } else if (card.id === 'perk:adrenaline') {
      s.upgrades.adrenaline = true;
    } else if (card.id === 'perk:wave_shield') {
      s.upgrades.maxShieldsPerWave += 1;
      s.shields = s.upgrades.maxShieldsPerWave;
    } else if (card.id === 'perk:blast_rounds') {
      s.upgrades.blastRounds = true;
    } else if (card.id === 'perk:field_medic') {
      s.upgrades.fieldMedic = true;
      s.hp = Math.min(s.maxHp, s.hp + 20);
    }

    this.setCallout(s, `EQUIPPED: ${card.title.toUpperCase()}`);
    this.emitSound('coin', 1.15);
    return true;
  }

  private openUpgradeDraft(): void {
    this.phaseMode = 'upgrade';
    this.phaseTimer = 18;
    this.bannerText = 'TACTICAL ARMORY';
    this.bannerSub = 'CHOOSE 1 UPGRADE ON YOUR PHONE!';
    this.bannerTimer = 2.0;
    for (const s of Object.values(this.shooters)) {
      s.inCover = false;
      s.pickedUpgradeId = null;
      s.upgradeChoices = this.buildUpgradeDraftForPlayer(s);
      // Small breather heal on downed allies so they participate in the Armory!
      if (s.downed) {
        s.downed = false;
        s.hp = Math.round(s.maxHp * 0.45);
        s.reviveProgress = 0;
      }
      this.refillAllAmmo(s);
    }
  }

  private finalizeUpgradeDraft(): void {
    // Auto-pick option 1 for anyone who didn't pick in time
    for (const s of Object.values(this.shooters)) {
      if (!s.pickedUpgradeId && s.upgradeChoices.length > 0) {
        this.applyUpgradeToPlayer(s, s.upgradeChoices[0].id);
      }
    }
    const enc = this.currentEncounter();
    const nextIdx = this.encounterIndex + 1;
    const stageCleared = nextIdx >= CAMPAIGN_ENCOUNTERS.length || CAMPAIGN_ENCOUNTERS[nextIdx].stage > enc.stage;
    this.phaseMode = 'transition';
    this.transitionTotal = stageCleared ? 2.6 : 1.9;
    this.phaseTimer = this.transitionTotal;
    this.bannerText = stageCleared ? `STAGE ${enc.stage} CLEAR!` : 'MOVE UP!';
    this.bannerSub =
      nextIdx < CAMPAIGN_ENCOUNTERS.length
        ? `ADVANCING TO ${CAMPAIGN_ENCOUNTERS[nextIdx].stageTitle}`
        : 'EXTRACTION POINT';
    this.bannerTimer = this.transitionTotal;
    this.emitSound('go');
  }

  private pickLivingPlayerId(): string {
    const alive = this.players.filter((p) => !this.shooters[p.id]?.downed);
    const pool = alive.length > 0 ? alive : this.players;
    return pickRandom(pool).id;
  }

  private spawnEnemy(kind: EnemyKind, rawX?: number): void {
    const x = clamp(rawX ?? randRange(-0.56, 0.56), -0.68, 0.68);
    const isBoss = kind === 'boss';
    const baseHp: Record<EnemyKind, number> = {
      walker: 52,
      runner: 36,
      spitter: 48,
      licker: 44,
      riot: 88,
      brute: 150,
      boss: 420,
    };
    const loopScale = this.loopMultiplier();
    const hp = Math.round(
      baseHp[kind] * (isBoss ? this.playerScale : 0.88 + this.playerScale * 0.16) * this.difficultyMult * loopScale
    );
    const targetDepth: Record<EnemyKind, number> = {
      walker: randRange(0.76, 0.9),
      runner: randRange(0.84, 0.95),
      spitter: randRange(0.42, 0.6),
      licker: randRange(0.68, 0.86),
      riot: randRange(0.68, 0.82),
      brute: randRange(0.72, 0.86),
      boss: 0.62,
    };
    const startY = kind === 'licker' ? randRange(-0.46, -0.3) : isBoss ? -0.02 : randRange(-0.02, 0.14);
    const chargeDur: Record<EnemyKind, number> = {
      walker: 2.0,
      runner: 1.55,
      spitter: 1.85,
      licker: 1.5,
      riot: 2.0,
      brute: 2.25,
      boss: 2.1,
    };
    const speedFactor = 1 + (this.loopNum - 1) * 0.12;

    this.enemies.push({
      id: ++this.entitySeq,
      kind,
      x,
      y: startY,
      vx: kind === 'runner' ? (Math.random() < 0.5 ? -0.34 : 0.34) * speedFactor : isBoss ? 0.24 * speedFactor : 0,
      depth: isBoss ? 0.28 : randRange(0.14, 0.26),
      targetDepth: targetDepth[kind],
      hp,
      maxHp: hp,
      armorBroken: false,
      attackTimer: randRange(1.8, 3.2) / (this.difficultyMult * speedFactor),
      attackCharge: 0,
      attackChargeDur: Math.max(1.05, chargeDur[kind] / (this.difficultyMult * speedFactor)),
      targetPlayerId: this.pickLivingPlayerId(),
      hitFlash: 0,
      staggerTimer: 0,
      phase: 1,
      mutated: this.loopNum > 1,
      swaySeed: randRange(0, Math.PI * 2),
      dyingTimer: 0,
    });
  }

  private setCallout(s: ShooterPlayerState, text: string): void {
    s.lastCallout = text;
    s.calloutTimer = 1.25;
  }

  private startReload(s: ShooterPlayerState, fromCover = false): void {
    const w = s.activeWeapon;
    const maxAmmo = this.maxAmmoFor(s, w);
    if (s.downed || s.reloading || s.ammoByWeapon[w] >= maxAmmo) return;
    const baseTime = fromCover ? 0.42 : 0.62;
    s.reloadTotal = Math.max(0.22, baseTime / s.upgrades.reloadSpeedMult);
    s.reloadTimer = s.reloadTotal;
    s.reloading = true;
    this.setCallout(s, 'RELOADING…');
    this.emitSound('reload');
    if (fromCover && s.upgrades.coverHeal > 0) {
      s.hp = Math.min(s.maxHp, s.hp + s.upgrades.coverHeal);
      s.healFlash = 0.7;
    }
  }

  private equipCrateWeapon(s: ShooterPlayerState, weapon: ShooterWeapon): void {
    if (s.primaryWeapon === weapon) {
      s.upgrades.weaponLevels[weapon] = Math.min(5, s.upgrades.weaponLevels[weapon] + 1);
      this.setCallout(s, `${WEAPON_SPECS[weapon].label} LV.${s.upgrades.weaponLevels[weapon]}!`);
    } else {
      s.primaryWeapon = weapon;
      this.setCallout(s, `${WEAPON_SPECS[weapon].label}!`);
    }
    s.activeWeapon = weapon;
    s.ammoByWeapon[weapon] = this.maxAmmoFor(s, weapon);
    s.reloading = false;
    s.reloadTimer = 0;
    this.emitSound('coin');
  }

  protected onInput(playerId: string, packet: PlayerInputPacket): void {
    const s = this.shooters[playerId];
    if (!s) return;

    if (packet.type === 'pick_upgrade' && this.phaseMode === 'upgrade') {
      if (typeof packet.upgradeId === 'string') {
        this.applyUpgradeToPlayer(s, packet.upgradeId);
      }
      return;
    }

    if (packet.type === 'coop_action' && typeof packet.action === 'string') {
      this.handleCoopAction(packet.action);
      return;
    }

    if (packet.type === 'switch_weapon') {
      if (!s.primaryWeapon) return;
      s.activeWeapon = s.activeWeapon === 'pistol' ? s.primaryWeapon : 'pistol';
      s.reloading = false;
      s.reloadTimer = 0;
      this.setCallout(s, WEAPON_SPECS[s.activeWeapon].label);
      this.emitSound('reload', 1.25);
      return;
    }

    if (packet.type === 'aim') {
      s.aimX = clamp(safeNumber(packet.x, s.aimX), -0.98, 0.98);
      s.aimY = clamp(safeNumber(packet.y, s.aimY), -0.94, 0.94);
      return;
    }

    if (packet.type === 'cover') {
      const wantCover = Boolean(packet.active);
      s.inCover = wantCover;
      if (wantCover && !s.downed && s.ammoByWeapon[s.activeWeapon] < this.maxAmmoFor(s, s.activeWeapon)) {
        this.startReload(s, true);
      }
      return;
    }

    if (packet.type === 'reload') {
      this.startReload(s, false);
      return;
    }

    if (packet.type === 'shoot' || packet.type === 'action') {
      if (packet.x !== undefined) s.aimX = clamp(safeNumber(packet.x, s.aimX), -0.98, 0.98);
      if (packet.y !== undefined) s.aimY = clamp(safeNumber(packet.y, s.aimY), -0.94, 0.94);
      this.handleShot(s);
    }
  }

  private handleShot(s: ShooterPlayerState): void {
    if (this.phaseMode !== 'combat') return;
    if (s.downed) return;
    if (s.inCover) {
      this.setCallout(s, 'RELEASE COVER TO FIRE!');
      return;
    }
    if (s.reloading || s.fireCooldown > 0) return;

    const w = s.activeWeapon;
    if (s.ammoByWeapon[w] <= 0) {
      this.startReload(s, false);
      return;
    }

    const spec = WEAPON_SPECS[w];
    const adrenalineBoost = s.upgrades.adrenaline && s.combo >= 5 ? 1.32 : 1.0;
    const weaponLvl = s.upgrades.weaponLevels[w];
    const weaponDmgMult = (1 + (weaponLvl - 1) * 0.26) * s.upgrades.damageMult;

    s.ammoByWeapon[w] -= 1;
    s.fireCooldown = spec.cooldown / adrenalineBoost;
    s.muzzleFlash = 1;
    s.recoil = w === 'shotgun' || w === 'magnum' ? 1 : 0.55;
    s.shotsFired += 1;

    if (s.ammoByWeapon[w] === 0) {
      this.setCallout(s, 'EMPTY! COVER TO RELOAD');
    }

    this.emitSound(w === 'shotgun' || w === 'magnum' ? 'shotgun' : 'gunshot', w === 'smg' ? 1.25 : w === 'burst' ? 1.15 : 1);

    const sx = s.aimX;
    const sy = s.aimY;
    const aimAssist = spec.spreadRadius + 0.032 + s.upgrades.aimAssistBonus;
    let didHit = false;
    let didCrit = false;
    let didBlast = false;

    // 1. Incoming shootable projectiles (Time Crisis intercept!)
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      const px = pr.fromX + (pr.targetX - pr.fromX) * pr.progress;
      const py = pr.fromY + (pr.targetY - pr.fromY) * pr.progress;
      const prR = (pr.kind === 'rocket' ? 0.11 : 0.09) * (0.55 + pr.progress * 0.85) + aimAssist;
      if (Math.hypot(sx - px, sy - py) <= prR) {
        pr.hp -= spec.damage * weaponDmgMult;
        didHit = true;
        if (pr.hp <= 0) {
          this.projectiles.splice(i, 1);
          this.awardPoints(s, pr.kind === 'rocket' ? 180 : 85);
          this.setCallout(s, pr.kind === 'rocket' ? 'ROCKET INTERCEPT! +180' : 'INTERCEPT! +85');
          this.emitSound('boom', 1.2);
          this.emitImpact({
            playerId: s.playerId,
            power: 0.72,
            x: (px + 1) * 0.5,
            y: (py + 1) * 0.5,
            kind: 'explosion',
            freezeMs: 42,
            shakePx: 14,
            label: 'INTERCEPT!',
          });
        }
        break;
      }
    }

    // 2. Co-Op Downed Teammate Revive Beacon
    if (!didHit && this.players.length > 1) {
      const downedList = Object.values(this.shooters).filter((other) => other.downed && other.playerId !== s.playerId);
      for (let i = 0; i < downedList.length; i++) {
        const ally = downedList[i];
        const bx = -0.35 + i * 0.35;
        const by = 0.25;
        if (Math.hypot(sx - bx, sy - by) <= 0.13 + aimAssist) {
          didHit = true;
          ally.reviveProgress += s.upgrades.fieldMedic ? 2 : 1;
          if (ally.reviveProgress >= 2) {
            ally.downed = false;
            ally.hp = Math.round(ally.maxHp * (s.upgrades.fieldMedic ? 0.8 : 0.6));
            ally.reviveProgress = 0;
            ally.healFlash = 1;
            s.revives += 1;
            this.awardPoints(s, 220);
            this.setCallout(s, 'ALLY REVIVED! +220');
            this.setCallout(ally, 'REVIVED! BACK IN ACTION!');
            this.emitSound('heal');
          } else {
            this.setCallout(s, 'SHOOT AGAIN TO REVIVE!');
            this.emitSound('pop');
          }
          break;
        }
      }
    }

    // 3. Interactive World Props (Barrels, Medkits, Weapon Crates)
    if (!didHit) {
      for (const prop of this.props) {
        if (!prop.active) continue;
        if (Math.hypot(sx - prop.x, sy - prop.y) <= 0.095 + aimAssist) {
          didHit = true;
          this.triggerProp(prop, s);
          break;
        }
      }
    }

    // 4. Enemies (front-most first!)
    const sortedEnemies = [...this.enemies]
      .filter((e) => e.dyingTimer <= 0 && e.hp > 0)
      .sort((a, b) => b.depth - a.depth);

    let enemiesHitThisShot = 0;
    for (const enemy of sortedEnemies) {
      if (enemiesHitThisShot >= spec.maxTargets) break;
      const g = enemyGeometry(enemy.kind, enemy.depth);
      const headX = enemy.x;
      const headY = enemy.y + g.headDy;
      const distHead = Math.hypot(sx - headX, sy - headY);
      const distBody = Math.hypot(sx - enemy.x, sy - enemy.y);

      const isBossCore =
        enemy.kind === 'boss' && Math.hypot(sx - enemy.x, sy - (enemy.y + 0.01 * g.scale)) <= g.headR * 1.15 + aimAssist * 0.75;
      const isHeadshot = distHead <= g.headR + aimAssist * 0.88 || isBossCore;
      const isBodyHit = distBody <= g.bodyR + aimAssist;

      if (!isHeadshot && !isBodyHit) continue;

      didHit = true;
      enemiesHitThisShot += 1;

      let dmg = spec.damage * weaponDmgMult;
      if (isHeadshot) {
        didCrit = true;
        const critMult = (enemy.kind === 'boss' ? 1.85 : 2.25) + s.upgrades.critBonus;
        dmg = Math.round(dmg * critMult);
      } else if (enemy.kind === 'riot' && !enemy.armorBroken && !spec.armorPiercing) {
        dmg = Math.round(dmg * 0.55);
      } else {
        dmg = Math.round(dmg);
      }

      if (enemy.kind === 'riot' && (isHeadshot || spec.armorPiercing)) {
        enemy.armorBroken = true;
      }

      enemy.hp -= dmg;
      enemy.hitFlash = 1;
      if (isHeadshot || w === 'shotgun' || w === 'magnum') {
        enemy.staggerTimer = enemy.kind === 'boss' ? 0.35 : 0.65;
        if (enemy.attackCharge > 0) {
          enemy.attackCharge = 0;
          enemy.attackTimer = Math.max(enemy.attackTimer, 1.35);
        }
      }

      // Explosive Rounds Perk: every 5th hit blasts nearby hostiles!
      if (s.upgrades.blastRounds) {
        s.hitCounterForBlast += 1;
        if (s.hitCounterForBlast >= s.upgrades.blastEvery) {
          s.hitCounterForBlast = 0;
          didBlast = true;
          this.emitSound('boom', 1.3);
          for (const other of this.enemies) {
            if (other.id === enemy.id || other.hp <= 0 || other.dyingTimer > 0) continue;
            if (Math.hypot(other.x - enemy.x, (other.depth - enemy.depth) * 0.7) <= 0.42) {
              other.hp -= Math.round(45 * s.upgrades.damageMult);
              other.hitFlash = 1;
              if (other.hp <= 0) this.killEnemy(other, s, false);
            }
          }
        }
      }

      if (enemy.hp <= 0) {
        this.killEnemy(enemy, s, isHeadshot);
      } else {
        const pts = isHeadshot ? 45 : 20;
        this.awardPoints(s, pts);
        if (isHeadshot) {
          this.setCallout(s, enemy.kind === 'boss' ? 'CRITICAL HIT!' : 'HEADSHOT!');
          this.emitSound('hit', 1.45);
          if (enemy.kind === 'boss') {
            this.emitImpact({
              playerId: s.playerId,
              power: 0.65,
              x: (headX + 1) * 0.5,
              y: (headY + 1) * 0.5,
              kind: 'boss_hit',
              freezeMs: 30,
              shakePx: 10,
              label: 'CRIT!',
            });
          }
        } else {
          this.emitSound('hit', 0.95);
        }
      }
    }

    if (didHit) {
      s.shotsHit += 1;
      s.combo += 1;
      s.comboTimer = 4.4;
      if (s.combo > s.maxCombo) s.maxCombo = s.combo;
    } else {
      s.combo = 0;
      s.comboTimer = 0;
    }

    this.tracers.push({
      id: ++this.tracerSeq,
      playerId: s.playerId,
      color: this.playerMap.get(s.playerId)?.color ?? '#FACC15',
      x: sx,
      y: sy,
      hit: didHit,
      crit: didCrit,
      blast: didBlast,
      weapon: w,
      life: 0.26,
    });
    if (this.tracers.length > 28) this.tracers.splice(0, this.tracers.length - 28);
  }

  private awardPoints(s: ShooterPlayerState, base: number): void {
    const comboMult = s.combo >= 10 ? 3 : s.combo >= 5 ? 2 : s.combo >= 3 ? 1.5 : 1;
    const adrenMult = s.upgrades.adrenaline && s.combo >= 5 ? 1.35 : 1;
    const pts = Math.round(base * comboMult * adrenMult * (1 + (this.loopNum - 1) * 0.25));
    this.addScore(s.playerId, pts);
    this.squadScore += pts;
  }

  private killEnemy(enemy: EnemyEntity, s: ShooterPlayerState, isHeadshot: boolean): void {
    enemy.hp = 0;
    enemy.dyingTimer = enemy.kind === 'boss' ? 1.4 : 0.42;
    enemy.attackCharge = 0;
    s.kills += 1;
    this.squadKills += 1;
    if (isHeadshot) {
      s.headshots += 1;
      if (s.upgrades.vampiricHeal > 0) {
        s.hp = Math.min(s.maxHp, s.hp + s.upgrades.vampiricHeal);
        s.healFlash = 0.6;
      }
    }
    if (enemy.kind === 'boss') {
      this.bossesDefeated += 1;
      // Immediately clear remaining boss adds & mid-air rockets so the squad never dies after killing the Boss!
      const enc = this.currentEncounter();
      for (let i = 0; i < enc.spawns.length; i++) this.spawnedIndices.add(i);
      this.projectiles = [];
      for (const other of this.enemies) {
        if (other !== enemy && other.hp > 0) {
          other.hp = 0;
          other.dyingTimer = 0.35;
          other.attackCharge = 0;
        }
      }
    }

    const killBase: Record<EnemyKind, number> = {
      walker: 100,
      runner: 130,
      spitter: 140,
      licker: 160,
      riot: 190,
      brute: 260,
      boss: 1200,
    };
    const bonus = killBase[enemy.kind] + (isHeadshot ? 80 : 0);
    this.awardPoints(s, bonus);
    this.setCallout(s, enemy.kind === 'boss' ? 'TYRANT ELIMINATED! +1200' : isHeadshot ? `HEADSHOT! +${bonus}` : `ELIMINATED +${bonus}`);

    if (enemy.kind === 'boss') {
      this.emitSound('boom', 0.8);
      this.emitImpact({
        playerId: s.playerId,
        power: 1.0,
        x: (enemy.x + 1) * 0.5,
        y: (enemy.y + 1) * 0.5,
        kind: 'explosion',
        freezeMs: 115,
        shakePx: 30,
        label: 'BOSS DOWN!',
      });
    } else if (isHeadshot) {
      this.emitSound('smash', 1.35);
      this.emitImpact({
        playerId: s.playerId,
        power: 0.55,
        x: (enemy.x + 1) * 0.5,
        y: clamp((enemy.y - 0.1 + 1) * 0.5, 0.1, 0.9),
        kind: 'headshot',
        freezeMs: 26,
        shakePx: 8,
        label: 'HEADSHOT!',
      });
    } else {
      this.emitSound('smash', 0.95);
    }
  }

  private triggerProp(prop: WorldProp, s: ShooterPlayerState): void {
    prop.active = false;
    if (prop.kind === 'barrel') {
      prop.explodeTimer = 0.72;
      this.emitSound('boom');
      const blastR = s.upgrades.blastRounds ? 0.82 : 0.65;
      let blasted = 0;
      for (const e of this.enemies) {
        if (e.dyingTimer > 0 || e.hp <= 0) continue;
        const dist = Math.hypot(e.x - prop.x, (e.depth - prop.depth) * 0.75);
        if (dist <= blastR) {
          blasted += 1;
          e.hp -= Math.round(130 * s.upgrades.damageMult);
          e.hitFlash = 1;
          e.staggerTimer = 0.8;
          e.attackCharge = 0;
          if (e.hp <= 0) this.killEnemy(e, s, false);
        }
      }
      this.awardPoints(s, 120 + blasted * 60);
      this.setCallout(s, blasted > 0 ? `FUEL BLAST! x${blasted}` : 'BOOM!');
      this.emitImpact({
        playerId: s.playerId,
        power: 0.92,
        x: (prop.x + 1) * 0.5,
        y: (prop.y + 1) * 0.5,
        kind: 'explosion',
        freezeMs: 60,
        shakePx: 24,
        label: 'BOOM!',
      });
    } else if (prop.kind === 'medkit') {
      const healAmt = s.upgrades.fieldMedic ? 55 : 35;
      for (const ally of Object.values(this.shooters)) {
        if (ally.downed) {
          ally.downed = false;
          ally.hp = Math.round(ally.maxHp * 0.65);
          ally.reviveProgress = 0;
          s.revives += 1;
        } else {
          ally.hp = Math.min(ally.maxHp, ally.hp + healAmt);
        }
        ally.healFlash = 1;
      }
      this.awardPoints(s, 110);
      this.setCallout(s, `GREEN HERB! SQUAD +${healAmt} HP`);
      this.emitSound('heal');
    } else if (prop.kind === 'crate_shotgun') {
      this.equipCrateWeapon(s, 'shotgun');
    } else if (prop.kind === 'crate_smg') {
      this.equipCrateWeapon(s, 'smg');
    } else if (prop.kind === 'crate_magnum') {
      this.equipCrateWeapon(s, 'magnum');
    } else if (prop.kind === 'crate_burst') {
      this.equipCrateWeapon(s, 'burst');
    }
  }

  private dealDamageToPlayer(playerId: string, amount: number, sourceX: number, sourceY: number): void {
    const s = this.shooters[playerId];
    if (!s || s.downed) return;

    if (s.inCover) {
      this.setCallout(s, 'BLOCKED BY COVER!');
      this.emitSound('hit', 1.6);
      return;
    }

    if (s.shields > 0) {
      s.shields -= 1;
      s.shieldFlash = 1;
      this.setCallout(s, 'AEGIS SHIELD BLOCKED!');
      this.emitSound('bell', 1.25);
      return;
    }

    const dmg = Math.round(amount * this.difficultyMult * (1 + (this.loopNum - 1) * 0.15));
    s.hp = Math.max(0, s.hp - dmg);
    s.damageFlash = 1;
    s.combo = 0;
    s.comboTimer = 0;
    this.emitSound('hurt');
    this.emitImpact({
      playerId: s.playerId,
      power: 0.65,
      x: clamp((sourceX + 1) * 0.5, 0.1, 0.9),
      y: clamp((sourceY + 1) * 0.5, 0.1, 0.9),
      kind: 'damage',
      freezeMs: 25,
      shakePx: 14,
      label: `-${dmg} HP`,
    });

    if (s.hp <= 0) {
      s.downed = true;
      s.inCover = false;
      s.reloading = false;
      this.setCallout(s, this.players.length > 1 ? 'DOWNED! NEED REVIVE!' : 'SQUAD DOWN!');
    }
  }

  protected onTick(dt: number): void {
    if (this.bannerTimer > 0) this.bannerTimer = Math.max(0, this.bannerTimer - dt);

    for (let i = this.tracers.length - 1; i >= 0; i--) {
      this.tracers[i].life -= dt;
      if (this.tracers[i].life <= 0) this.tracers.splice(i, 1);
    }
    for (const pr of this.props) {
      if (pr.explodeTimer > 0) pr.explodeTimer = Math.max(0, pr.explodeTimer - dt);
    }

    for (const s of Object.values(this.shooters)) {
      if (s.fireCooldown > 0) s.fireCooldown = Math.max(0, s.fireCooldown - dt);
      if (s.muzzleFlash > 0) s.muzzleFlash = Math.max(0, s.muzzleFlash - dt * 7);
      if (s.damageFlash > 0) s.damageFlash = Math.max(0, s.damageFlash - dt * 2.4);
      if (s.healFlash > 0) s.healFlash = Math.max(0, s.healFlash - dt * 2.1);
      if (s.shieldFlash > 0) s.shieldFlash = Math.max(0, s.shieldFlash - dt * 2.5);
      if (s.recoil > 0) s.recoil = Math.max(0, s.recoil - dt * 5.5);
      if (s.calloutTimer > 0) {
        s.calloutTimer = Math.max(0, s.calloutTimer - dt);
        if (s.calloutTimer === 0) s.lastCallout = '';
      }
      if (s.comboTimer > 0) {
        s.comboTimer = Math.max(0, s.comboTimer - dt);
        if (s.comboTimer === 0) s.combo = 0;
      }

      const targetCover = s.inCover && !s.downed ? 1 : 0;
      s.coverBlend += (targetCover - s.coverBlend) * Math.min(1, dt * 14);

      if (s.reloading) {
        s.reloadTimer -= dt;
        if (s.reloadTimer <= 0) {
          s.reloading = false;
          s.reloadTimer = 0;
          s.ammoByWeapon[s.activeWeapon] = this.maxAmmoFor(s, s.activeWeapon);
          this.setCallout(s, 'LOCKED & LOADED!');
        }
      }

      const w = s.activeWeapon;
      const curAmmo = s.ammoByWeapon[w];
      const maxAmmo = this.maxAmmoFor(s, w);
      this.playerStatus[s.playerId] = s.downed
        ? 'DOWNED · NEEDS REVIVE'
        : s.inCover
        ? `COVER · HP ${s.hp} · ${curAmmo}/${maxAmmo}`
        : `HP ${s.hp} · ${w.toUpperCase()} ${curAmmo}/${maxAmmo}`;
    }

    if (this.phaseMode === 'victory' || this.phaseMode === 'defeat') {
      this.phaseTimer -= dt;
      if (this.phaseTimer <= 0) this.forceFinish();
      return;
    }

    if (this.phaseMode === 'upgrade') {
      this.phaseTimer -= dt;
      // Bots pick an upgrade cleanly after ~1.2s
      for (const p of this.players) {
        const s = this.shooters[p.id];
        if (p.isBot && s && !s.pickedUpgradeId && this.phaseTimer <= 16.8 && s.upgradeChoices.length > 0) {
          this.applyUpgradeToPlayer(s, pickRandom(s.upgradeChoices).id);
        }
      }
      const allPicked = this.players.every((p) => {
        if (p.connected === false) return true;
        return Boolean(this.shooters[p.id]?.pickedUpgradeId);
      });
      if (allPicked || this.phaseTimer <= 0) {
        this.finalizeUpgradeDraft();
      }
      return;
    }

    if (this.phaseMode === 'continue_prompt') {
      this.phaseTimer -= dt;
      if (this.phaseTimer <= 0) {
        this.handleCoopAction('decline_continue');
      }
      return;
    }

    if (this.phaseMode === 'loop_choice') {
      // Wait for VIP/TV to choose Next Loop or Extract (auto-extract after 45s safety)
      this.phaseTimer -= dt;
      if (this.phaseTimer <= 0) {
        this.handleCoopAction('extract_win');
      }
      return;
    }

    if (this.phaseMode === 'transition') {
      this.phaseTimer -= dt;
      if (this.phaseTimer <= 0) {
        const prevStage = this.currentEncounter().stage;
        const nextIdx = this.encounterIndex + 1;
        if (nextIdx >= CAMPAIGN_ENCOUNTERS.length) {
          this.phaseMode = 'loop_choice';
          this.phaseTimer = 45;
          this.bannerText = `LOOP ${this.loopNum} CLEARED!`;
          this.bannerSub = 'PUSH INTO LOOP OVERDRIVE OR EXTRACT!';
          this.bannerTimer = 3.0;
          this.emitSound('win');
        } else {
          const nextStage = CAMPAIGN_ENCOUNTERS[nextIdx].stage;
          this.loadEncounter(nextIdx, nextStage > prevStage);
        }
      }
      return;
    }

    // Combat Phase!
    const enc = this.currentEncounter();
    this.encounterElapsed += dt;

    for (let i = 0; i < enc.spawns.length; i++) {
      if (this.spawnedIndices.has(i)) continue;
      const sp = enc.spawns[i];
      if (this.encounterElapsed >= sp.delay) {
        this.spawnedIndices.add(i);
        this.spawnEnemy(sp.kind, sp.x);
        // Scale extra flankers for 3–4P squads OR Loop 2+ overdrive!
        if (!enc.isBoss && (this.players.length >= 3 || this.loopNum >= 2) && i % 2 === 1 && sp.kind !== 'brute') {
          this.spawnEnemy(
            sp.kind === 'riot' ? 'runner' : sp.kind,
            clamp(-(sp.x ?? 0.2) + randRange(-0.15, 0.15), -0.62, 0.62)
          );
        }
      }
    }

    if (enc.isBoss) {
      const boss = this.enemies.find((e) => e.kind === 'boss' && e.hp > 0);
      if (boss) {
        if (boss.phase === 1 && boss.hp <= boss.maxHp * 0.5) {
          boss.phase = 2;
          this.bannerText = 'TYRANT ENRAGED!';
          this.bannerSub = 'SHOOT INCOMING ROCKETS OR TAKE COVER!';
          this.bannerTimer = 2.5;
          this.emitSound('boss_roar', 0.85);
        }
        this.bossReinforceTimer -= dt;
        if (this.bossReinforceTimer <= 0 && this.enemies.filter((e) => e.hp > 0).length < 4) {
          this.bossReinforceTimer = boss.phase === 2 ? 7.2 : 10.2;
          this.spawnEnemy(boss.phase === 2 ? 'spitter' : 'runner');
        }
        this.bossSupplyTimer -= dt;
        if (this.bossSupplyTimer <= 0) {
          this.bossSupplyTimer = 14;
          const inactive = this.props.filter((p) => !p.active);
          if (inactive.length > 0) {
            const pick = pickRandom(inactive);
            pick.active = true;
            pick.explodeTimer = 0;
          }
        }
      }
    }

    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (e.hitFlash > 0) e.hitFlash = Math.max(0, e.hitFlash - dt * 5);

      if (e.dyingTimer > 0) {
        e.dyingTimer -= dt;
        if (e.dyingTimer <= 0) this.enemies.splice(i, 1);
        continue;
      }

      if (e.staggerTimer > 0) {
        e.staggerTimer -= dt;
        continue;
      }

      const approachSpeed: Record<EnemyKind, number> = {
        walker: 0.11,
        runner: 0.25,
        spitter: 0.14,
        licker: 0.21,
        riot: 0.095,
        brute: 0.085,
        boss: 0.12,
      };
      if (e.depth < e.targetDepth) {
        e.depth = Math.min(e.targetDepth, e.depth + approachSpeed[e.kind] * (1 + (this.loopNum - 1) * 0.1) * dt);
      }

      if (e.kind === 'runner' || e.kind === 'boss') {
        const speedMult = e.kind === 'boss' && e.phase === 2 ? 1.55 : 1;
        e.x += e.vx * speedMult * dt;
        if (e.x < -0.58 || e.x > 0.58) {
          e.x = clamp(e.x, -0.58, 0.58);
          e.vx *= -1;
        }
      } else if (e.kind === 'licker') {
        e.x = clamp(e.x + Math.sin(this.elapsed * 2.4 + e.swaySeed) * 0.22 * dt, -0.62, 0.62);
      }

      if (e.depth >= e.targetDepth * 0.72) {
        if (e.attackCharge > 0) {
          e.attackCharge += dt / e.attackChargeDur;
          if (e.attackCharge >= 1) {
            e.attackCharge = 0;
            e.attackTimer = randRange(2.1, 3.4) / this.difficultyMult;
            this.executeEnemyAttack(e);
          }
        } else {
          e.attackTimer -= dt;
          if (e.attackTimer <= 0) {
            e.targetPlayerId = this.pickLivingPlayerId();
            e.attackCharge = 0.01;
            this.emitSound('alert', e.kind === 'boss' ? 0.85 : 1.1);
          }
        }
      }
    }

    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      pr.progress += pr.speed * dt;
      if (pr.progress >= 1) {
        this.projectiles.splice(i, 1);
        this.dealDamageToPlayer(pr.targetPlayerId, pr.damage, pr.targetX, pr.targetY);
      }
    }

    // Check squad wipe -> Offer Arcade CONTINUE if continuesLeft > 0!
    const anyAlive = Object.values(this.shooters).some((s) => !s.downed);
    if (!anyAlive) {
      if (this.continuesLeft > 0) {
        this.phaseMode = 'continue_prompt';
        this.phaseTimer = 14;
        this.bannerText = 'SQUAD DOWN!';
        this.bannerSub = `CONTINUE? (${this.continuesLeft} TACTICAL DROP${this.continuesLeft === 1 ? '' : 'S'} LEFT)`;
        this.bannerTimer = 2.5;
        this.emitSound('alert', 0.7);
      } else {
        this.phaseMode = 'defeat';
        this.phaseTimer = 2.2;
        this.bannerText = 'SQUAD OVERRUN!';
        this.bannerSub = `REACHED LOOP ${this.loopNum} · ${enc.stageTitle}`;
        this.bannerTimer = 2.5;
        this.emitSound('wrong');
      }
      return;
    }

    // Check encounter clear -> Open Tactical Armory Upgrade Draft (or Loop Choice after Boss!)
    const allSpawned = this.spawnedIndices.size >= enc.spawns.length;
    const livingEnemies = this.enemies.filter((e) => e.hp > 0 && e.dyingTimer <= 0).length;
    if (allSpawned && livingEnemies === 0 && this.projectiles.length === 0) {
      const nextIdx = this.encounterIndex + 1;
      const isLoopEnd = nextIdx >= CAMPAIGN_ENCOUNTERS.length;

      for (const s of Object.values(this.shooters)) {
        if (!s.downed) this.awardPoints(s, isLoopEnd ? 1000 : 200);
      }

      if (isLoopEnd) {
        this.phaseMode = 'loop_choice';
        this.phaseTimer = 45;
        this.bannerText = `LOOP ${this.loopNum} COMPLETE!`;
        this.bannerSub = 'CHOOSE: PUSH TO NEXT LOOP OR EXTRACT TO CHOPPER!';
        this.bannerTimer = 3.2;
        this.emitSound('win');
      } else {
        this.emitSound('clear');
        this.openUpgradeDraft();
      }
    }
  }

  private executeEnemyAttack(e: EnemyEntity): void {
    const target = this.shooters[e.targetPlayerId];
    if (!target || target.downed) return;

    if (e.kind === 'spitter') {
      this.projectiles.push({
        id: ++this.entitySeq,
        kind: 'acid',
        fromX: e.x,
        fromY: e.y - 0.08,
        targetPlayerId: target.playerId,
        targetX: randRange(-0.28, 0.28),
        targetY: randRange(-0.14, 0.16),
        progress: 0,
        speed: 0.62,
        damage: 16,
        hp: 15,
      });
      this.emitSound('whoosh', 1.3);
      return;
    }

    if (e.kind === 'boss') {
      if (e.phase === 2 || Math.random() < 0.55) {
        this.projectiles.push({
          id: ++this.entitySeq,
          kind: 'rocket',
          fromX: e.x,
          fromY: e.y - 0.12,
          targetPlayerId: target.playerId,
          targetX: randRange(-0.22, 0.22),
          targetY: randRange(-0.1, 0.12),
          progress: 0,
          speed: 0.48,
          damage: 26,
          hp: 25,
        });
        this.emitSound('boom', 1.35);
      } else {
        this.dealDamageToPlayer(target.playerId, 24, e.x, e.y);
      }
      return;
    }

    const meleeDmg: Record<EnemyKind, number> = {
      walker: 14,
      runner: 16,
      spitter: 14,
      licker: 18,
      riot: 18,
      brute: 24,
      boss: 26,
    };
    this.dealDamageToPlayer(target.playerId, meleeDmg[e.kind], e.x, e.y);
  }

  protected onBotStep(botId: string, dt: number, pulse: boolean): void {
    const s = this.shooters[botId];
    if (!s || s.downed || this.phaseMode !== 'combat') return;

    const imminent = this.enemies.some((e) => e.hp > 0 && e.targetPlayerId === botId && e.attackCharge > 0.72);
    const incomingProj = this.projectiles.some((p) => p.targetPlayerId === botId && p.progress > 0.68);
    if (imminent || incomingProj) {
      s.inCover = true;
      if (s.ammoByWeapon[s.activeWeapon] < this.maxAmmoFor(s, s.activeWeapon)) this.startReload(s, true);
      return;
    }
    s.inCover = false;

    if (s.ammoByWeapon[s.activeWeapon] <= 0) {
      this.startReload(s, true);
      return;
    }

    let tx = 0;
    let ty = 0;
    let hasTarget = false;

    const proj = this.projectiles[0];
    const med = this.props.find(
      (p) => p.active && p.kind === 'medkit' && Object.values(this.shooters).some((pl) => pl.hp < pl.maxHp * 0.7 || pl.downed)
    );
    const barrel = this.props.find(
      (p) => p.active && p.kind === 'barrel' && this.enemies.some((e) => e.hp > 0 && Math.abs(e.x - p.x) < 0.45)
    );
    const liveEnemies = this.enemies.filter((e) => e.hp > 0 && e.dyingTimer <= 0);
    const urgentEnemy = liveEnemies.find((e) => e.attackCharge > 0) ?? liveEnemies.sort((a, b) => b.depth - a.depth)[0];

    if (proj) {
      tx = proj.fromX + (proj.targetX - proj.fromX) * proj.progress;
      ty = proj.fromY + (proj.targetY - proj.fromY) * proj.progress;
      hasTarget = true;
    } else if (med) {
      tx = med.x;
      ty = med.y;
      hasTarget = true;
    } else if (barrel) {
      tx = barrel.x;
      ty = barrel.y;
      hasTarget = true;
    } else if (urgentEnemy) {
      const g = enemyGeometry(urgentEnemy.kind, urgentEnemy.depth);
      tx = urgentEnemy.x;
      ty = urgentEnemy.y + g.headDy * 0.65;
      hasTarget = true;
    }

    if (hasTarget) {
      s.aimX += (tx - s.aimX) * Math.min(1, dt * 6.5);
      s.aimY += (ty - s.aimY) * Math.min(1, dt * 6.5);
      if (pulse && Math.hypot(tx - s.aimX, ty - s.aimY) < 0.24) {
        this.handleShot(s);
      }
    }
  }

  protected getPlayerStatText(playerId: string): string {
    const s = this.shooters[playerId];
    if (!s) return '0 kills';
    const acc = s.shotsFired > 0 ? Math.round((s.shotsHit / s.shotsFired) * 100) : 0;
    return `${s.kills} Kills · ${s.headshots} Crits · ${acc}% Acc · ${s.upgrades.pickedHistory.length} Upgrades`;
  }

  public override getResults(): GameResultsPayload {
    const base = super.getResults();
    const enc = this.currentEncounter();
    const grade =
      this.phaseMode === 'victory'
        ? this.loopNum >= 2 || this.squadScore >= 8000
          ? 'S+ RANK'
          : this.squadScore >= 4500
          ? 'S-RANK'
          : this.squadScore >= 2800
          ? 'A-RANK'
          : 'B-RANK'
        : `LOOP ${this.loopNum} · STAGE ${enc.stage}/4`;

    base.headline =
      this.phaseMode === 'victory'
        ? `MISSION COMPLETE (${grade}) · Loop ${this.loopNum} · ${this.squadKills} Hostiles Eliminated!`
        : `SQUAD FALLEN (${grade}) · ${this.squadKills} Eliminated · ${this.bossesDefeated} Bosses Slain`;
    return base;
  }

  protected serializeState(): Record<string, unknown> {
    const enc = this.currentEncounter();
    const boss = this.enemies.find((e) => e.kind === 'boss' && e.hp > 0);
    return {
      loop: this.loopNum,
      stage: enc.stage,
      maxStages: 4,
      stageTitle: enc.stageTitle,
      zoneTitle: enc.zoneTitle,
      theme: enc.theme,
      encounterIndex: this.encounterIndex,
      totalEncounters: CAMPAIGN_ENCOUNTERS.length,
      phaseMode: this.phaseMode,
      phaseTimer: Number(Math.max(0, this.phaseTimer).toFixed(1)),
      continuesLeft: this.continuesLeft,
      bossesDefeated: this.bossesDefeated,
      transitionProgress:
        this.phaseMode === 'transition' && this.transitionTotal > 0
          ? Number(clamp(1 - this.phaseTimer / this.transitionTotal, 0, 1).toFixed(3))
          : 0,
      bannerText: this.bannerTimer > 0 ? this.bannerText : '',
      bannerSub: this.bannerTimer > 0 ? this.bannerSub : '',
      squadScore: this.squadScore,
      squadKills: this.squadKills,
      boss: boss
        ? {
            name: this.loopNum > 1 ? `APEX TYRANT (LOOP ${this.loopNum})` : 'BIO-TYRANT OMEGA',
            hp: boss.hp,
            maxHp: boss.maxHp,
            phase: boss.phase,
          }
        : null,
      players: this.players.map((p) => {
        const s = this.shooters[p.id];
        const w = s.activeWeapon;
        const maxAmmo = this.maxAmmoFor(s, w);
        const targetedByDanger =
          !s.downed &&
          (this.enemies.some((e) => e.hp > 0 && !e.dyingTimer && e.targetPlayerId === p.id && e.attackCharge > 0) ||
            this.projectiles.some((pr) => pr.targetPlayerId === p.id));
        return {
          playerId: p.id,
          name: p.name,
          color: p.color,
          classId: s.classId,
          className: OPERATIVE_CLASSES[s.classId].name,
          aimX: Number(s.aimX.toFixed(3)),
          aimY: Number(s.aimY.toFixed(3)),
          hp: s.hp,
          maxHp: s.maxHp,
          shields: s.shields,
          downed: s.downed,
          reviveProgress: s.reviveProgress,
          inCover: s.inCover,
          coverBlend: Number(s.coverBlend.toFixed(3)),
          targetedByDanger,
          weapon: w,
          weaponLabel: `${WEAPON_SPECS[w].label}${s.upgrades.weaponLevels[w] > 1 ? ` LV.${s.upgrades.weaponLevels[w]}` : ''}`,
          primaryWeapon: s.primaryWeapon,
          primaryLabel: s.primaryWeapon ? WEAPON_SPECS[s.primaryWeapon].label : null,
          ammo: s.ammoByWeapon[w],
          maxAmmo,
          reloading: s.reloading,
          reloadProgress: s.reloading ? Number(clamp(1 - s.reloadTimer / Math.max(0.1, s.reloadTotal), 0, 1).toFixed(2)) : 0,
          muzzleFlash: Number(s.muzzleFlash.toFixed(2)),
          damageFlash: Number(s.damageFlash.toFixed(2)),
          healFlash: Number(s.healFlash.toFixed(2)),
          shieldFlash: Number(s.shieldFlash.toFixed(2)),
          recoil: Number(s.recoil.toFixed(2)),
          kills: s.kills,
          headshots: s.headshots,
          combo: s.combo,
          lastCallout: s.lastCallout,
          upgradeChoices: this.phaseMode === 'upgrade' ? s.upgradeChoices : [],
          pickedUpgradeId: this.phaseMode === 'upgrade' ? s.pickedUpgradeId : null,
          perksCount: s.upgrades.pickedHistory.length,
          recentPerks: s.upgrades.pickedHistory.slice(-4),
        };
      }),
      enemies: this.enemies.map((e) => {
        const g = enemyGeometry(e.kind, e.depth);
        return {
          id: e.id,
          kind: e.kind,
          x: Number(e.x.toFixed(3)),
          y: Number(e.y.toFixed(3)),
          depth: Number(e.depth.toFixed(3)),
          scale: Number(g.scale.toFixed(3)),
          hp: e.hp,
          maxHp: e.maxHp,
          armorBroken: e.armorBroken,
          attackCharge: Number(e.attackCharge.toFixed(3)),
          targetPlayerId: e.targetPlayerId,
          hitFlash: Number(e.hitFlash.toFixed(2)),
          staggered: e.staggerTimer > 0,
          phase: e.phase,
          mutated: e.mutated,
          dying: e.dyingTimer > 0,
          dyingTimer: Number(e.dyingTimer.toFixed(2)),
          swaySeed: Number(e.swaySeed.toFixed(2)),
        };
      }),
      props: this.props
        .filter((pr) => pr.active || pr.explodeTimer > 0)
        .map((pr) => ({
          id: pr.id,
          kind: pr.kind,
          x: Number(pr.x.toFixed(3)),
          y: Number(pr.y.toFixed(3)),
          depth: Number(pr.depth.toFixed(3)),
          active: pr.active,
          explodeTimer: Number(pr.explodeTimer.toFixed(2)),
        })),
      projectiles: this.projectiles.map((pr) => ({
        id: pr.id,
        kind: pr.kind,
        x: Number((pr.fromX + (pr.targetX - pr.fromX) * pr.progress).toFixed(3)),
        y: Number((pr.fromY + (pr.targetY - pr.fromY) * pr.progress).toFixed(3)),
        progress: Number(pr.progress.toFixed(3)),
        targetPlayerId: pr.targetPlayerId,
      })),
      tracers: this.tracers.map((tr) => ({
        id: tr.id,
        playerId: tr.playerId,
        color: tr.color,
        x: Number(tr.x.toFixed(3)),
        y: Number(tr.y.toFixed(3)),
        hit: tr.hit,
        crit: tr.crit,
        blast: tr.blast,
        weapon: tr.weapon,
        life: Number(tr.life.toFixed(2)),
      })),
    };
  }
}
