import type { GameId, PlayerProfile } from '../../shared/types.js';
import { BaseGame, type GameCreateOptions } from './BaseGame.js';
import { ArcheryGame } from './games/ArcheryGame.js';
import { BowlingGame } from './games/BowlingGame.js';
import { BumperGame } from './games/BumperGame.js';
import { ChimneyGame } from './games/ChimneyGame.js';
import { CoinRushGame } from './games/CoinRushGame.js';
import { CookieGame } from './games/CookieGame.js';
import { DeadSectorGame } from './games/DeadSectorGame.js';
import { FishingGame } from './games/FishingGame.js';
import { GiftStackGame } from './games/GiftStackGame.js';
import { GolfGame } from './games/GolfGame.js';
import { HomeRunGame } from './games/HomeRunGame.js';
import { KartGame } from './games/KartGame.js';
import { MemoryGame } from './games/MemoryGame.js';
import { QuackocalypseGame } from './games/QuackocalypseGame.js';
import { ReflexGame } from './games/ReflexGame.js';
import { RhythmGame } from './games/RhythmGame.js';
import { SleighGame } from './games/SleighGame.js';
import { SnowballGame } from './games/SnowballGame.js';
import { TennisGame } from './games/TennisGame.js';
import { TriviaGame } from './games/TriviaGame.js';
import { TugOfWarGame } from './games/TugOfWarGame.js';

type GameCtor = new (
  id: GameId,
  players: PlayerProfile[],
  options?: GameCreateOptions
) => BaseGame;

const REGISTRY: Record<GameId, GameCtor> = {
  bowling: BowlingGame,
  tennis: TennisGame,
  archery: ArcheryGame,
  golf: GolfGame,
  homerun: HomeRunGame,
  bumper: BumperGame,
  coinrush: CoinRushGame,
  tugofwar: TugOfWarGame,
  fishing: FishingGame,
  rhythm: RhythmGame,
  reflex: ReflexGame,
  memory: MemoryGame,
  trivia: TriviaGame,
  snowball: SnowballGame,
  sleigh: SleighGame,
  giftstack: GiftStackGame,
  chimney: ChimneyGame,
  cookie: CookieGame,
  kart: KartGame,
  deadsector: DeadSectorGame,
  quackocalypse: QuackocalypseGame,
};

export function createGame(
  id: GameId,
  players: PlayerProfile[],
  options?: GameCreateOptions
): BaseGame {
  const Ctor = REGISTRY[id];
  if (!Ctor) {
    throw new Error(`Unregistered gameId: ${id}`);
  }
  return new Ctor(id, players, options);
}
