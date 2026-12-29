export type GameCategory = 'sports' | 'party' | 'skill' | 'holiday' | 'coop';

export type PartyGameId =
  | 'bowling'
  | 'tennis'
  | 'archery'
  | 'golf'
  | 'homerun'
  | 'bumper'
  | 'coinrush'
  | 'tugofwar'
  | 'fishing'
  | 'rhythm'
  | 'reflex'
  | 'memory'
  | 'trivia'
  | 'snowball'
  | 'sleigh'
  | 'giftstack'
  | 'chimney'
  | 'cookie'
  | 'kart';

export type CoopGameId = 'deadsector' | 'quackocalypse';

export type GameId = PartyGameId | CoopGameId;

export type ControllerLayout =
  | 'bowling'
  | 'tennis'
  | 'archery'
  | 'golf'
  | 'swing'
  | 'joystick_action'
  | 'rhythm'
  | 'reflex'
  | 'memory'
  | 'trivia'
  | 'fishing'
  | 'tug'
  | 'steer'
  | 'drop'
  | 'chimney'
  | 'cookie'
  | 'shooter'
  | 'twin_stick';

export type PartyTheme = 'christmas' | 'wii' | 'neon';

export type PartyModeType = 'quickplay' | 'board' | 'cup' | 'shuffle' | 'practice' | 'coop';

export type RoomPhase =
  | 'lobby'
  | 'board'
  | 'cup_intro'
  | 'game_intro'
  | 'playing'
  | 'game_results'
  | 'mode_results';

export interface GameDefinition {
  id: GameId;
  title: string;
  subtitle: string;
  category: GameCategory;
  icon: string;
  accentColor: string;
  minPlayers: number;
  maxPlayers: number;
  durationSec: number;
  controllerLayout: ControllerLayout;
  supportsMotion: boolean;
  motionHint?: string;
  controlsSummary: string;
  howToPlay: string[];
  actionLabel?: string;
  holidayTag?: boolean;
  isCoop?: boolean;
}

export interface AvatarOption {
  id: string;
  name: string;
  emoji: string;
  baseSkin: string;
  accent: string;
  cheek: string;
}

export interface HatOption {
  id: string;
  name: string;
  emoji: string;
}

export interface ColorOption {
  id: string;
  name: string;
  hex: string;
  light: string;
  dark: string;
}

export interface PlayerProfile {
  id: string;
  name: string;
  avatarId: string;
  hatId: string;
  color: string;
  colorLight: string;
  colorDark: string;
  connected: boolean;
  isVip: boolean;
  isBot: boolean;
  ready: boolean;
  sessionScore: number;
  wins: number;
  joinedAt: number;
}

export interface GameResultEntry {
  playerId: string;
  name: string;
  color: string;
  avatarId: string;
  hatId: string;
  score: number;
  rank: number;
  pointsAwarded: number;
  coinsAwarded: number;
  statText: string;
  awardTag?: string;
}

export interface GameResultsPayload {
  gameId: GameId;
  gameTitle: string;
  entries: GameResultEntry[];
  headline: string;
  mvpPlayerId?: string;
}

export interface LobbyReactionEvent {
  id: string;
  playerId: string;
  playerName: string;
  color: string;
  kind: 'snowball' | 'confetti' | 'cheer' | 'bell' | 'star';
  x: number;
  y: number;
  timestamp: number;
}

export interface BoardTile {
  index: number;
  x: number; // normalized 0..100
  y: number; // normalized 0..100
  type: 'start' | 'coins' | 'present' | 'star_spot' | 'blizzard' | 'shortcut' | 'steal' | 'bonus';
  label: string;
}

export interface BoardPlayerState {
  playerId: string;
  tileIndex: number;
  coins: number;
  stars: number;
  lastRoll: number | null;
  hasRolledThisTurn: boolean;
  totalMoved: number;
  minigameWins: number;
  presentsOpened: number;
}

export interface BoardStateSnapshot {
  turn: number;
  maxTurns: number;
  subPhase: 'rolling' | 'resolving' | 'star_offer' | 'pre_minigame' | 'finished';
  activeRollerId: string | null;
  starTileIndex: number;
  starCost: number;
  players: Record<string, BoardPlayerState>;
  lastEvent: {
    id: number;
    playerId: string;
    title: string;
    detail: string;
    kind: 'good' | 'chaos' | 'star' | 'neutral';
  } | null;
  pendingStarBuyerId: string | null;
  upcomingMinigameId: GameId | null;
}

export interface CupDefinition {
  id: string;
  title: string;
  subtitle: string;
  icon: string;
  accent: string;
  games: GameId[];
}

export interface CupStateSnapshot {
  cupId: string;
  title: string;
  gameIds: GameId[];
  currentIndex: number; // 0..gameIds.length-1
  standings: Array<{
    playerId: string;
    points: number;
    wins: number;
  }>;
  playedGames: GameId[];
  isShuffle: boolean;
}

export interface ModeFinalAward {
  title: string;
  description: string;
  playerId: string;
  icon: string;
}

export interface ModeResultsPayload {
  mode: PartyModeType;
  title: string;
  standings: Array<{
    playerId: string;
    name: string;
    color: string;
    avatarId: string;
    hatId: string;
    rank: number;
    primaryScore: number;
    primaryLabel: string;
    secondaryScore: number;
    secondaryLabel: string;
  }>;
  awards: ModeFinalAward[];
}

export interface GameSoundCue {
  id: number;
  sfx:
    | 'tick'
    | 'go'
    | 'hit'
    | 'smash'
    | 'strike'
    | 'coin'
    | 'splash'
    | 'boom'
    | 'bell'
    | 'cheer'
    | 'wrong'
    | 'whoosh'
    | 'pop'
    | 'win'
    | 'dice'
    | 'star'
    | 'gunshot'
    | 'shotgun'
    | 'reload'
    | 'alert'
    | 'hurt'
    | 'heal'
    | 'clear'
    | 'boss_roar';
  pitch?: number;
}

export interface GameImpactEvent {
  id: number;
  playerId?: string;
  /** Normalized impact force 0.15..1.0 driven by swing speed + timing precision */
  power: number;
  /** Exact normalized screen contact point (0..1, 0..1) */
  x: number;
  y: number;
  kind:
    | 'bat_hit'
    | 'homerun'
    | 'moonshot'
    | 'foul'
    | 'tennis_hit'
    | 'tennis_smash'
    | 'bowl_pins'
    | 'bowl_strike'
    | 'headshot'
    | 'explosion'
    | 'damage'
    | 'boss_hit';
  /** Impact hit-stop freeze duration in ms (0..145) */
  freezeMs: number;
  /** Power-scaled camera shake amplitude in px (4..36) */
  shakePx: number;
  /** Optional short punchy contact callout at the strike point */
  label?: string;
}

export interface GameSnapshot {
  gameId: GameId;
  elapsed: number;
  duration: number;
  remaining: number;
  phase: 'intro' | 'playing' | 'finished';
  paused?: boolean;
  pausedBy?: string | null;
  introRemaining: number;
  /** Full length of the how-to-play countdown, for progress bars. */
  introTotal?: number;
  /** Players who tapped "Ready" on the how-to-play screen. Only sent during the intro. */
  readyPlayers?: string[];
  hudMessage?: string;
  scores: Record<string, number>;
  playerStatus?: Record<string, string>;
  state: Record<string, unknown>;
  soundCue?: GameSoundCue | null;
  impact?: GameImpactEvent | null;
}

export interface RoomSnapshot {
  code: string;
  theme: PartyTheme;
  phase: RoomPhase;
  mode: PartyModeType;
  paused?: boolean;
  pausedBy?: string | null;
  players: PlayerProfile[];
  minPlayers: number;
  maxPlayers: number;
  activeGameId: GameId | null;
  muted: boolean;
  board: BoardStateSnapshot | null;
  cup: CupStateSnapshot | null;
  lastGameResults: GameResultsPayload | null;
  modeResults: ModeResultsPayload | null;
  joinUrl: string;
}

export interface PlayerInputPacket {
  type: string;
  [key: string]: unknown;
}

export interface CoopSavePlayerSnapshot {
  name: string;
  score: number;
  hp: number;
  maxHp: number;
  kills: number;
  revives: number;
  data: Record<string, unknown>;
}

export interface CoopSaveData {
  version: 1;
  gameId: CoopGameId;
  savedAt: number;
  loopNum: number;
  stage: number;
  encounterIndex: number;
  continuesLeft: number;
  elapsed: number;
  difficulty: 'normal' | 'hardcore';
  squadScore: number;
  squadKills: number;
  bossesDefeated: number;
  phaseMode: 'combat' | 'upgrade' | 'loop_choice';
  players: CoopSavePlayerSnapshot[];
}

export interface ServerNetworkInfo {
  port: number;
  lanIp: string;
  joinBaseUrl: string;
  isHttps: boolean;
}

