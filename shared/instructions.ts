import type { CoopGameId, GameId, PartyGameId } from './types.js';

/**
 * Plain "how to play" text shown before every game: on the TV (goal + the rules from `howToPlay`)
 * and on each phone (what to do with THIS phone, in the control mode it is actually using).
 *
 * Keep each step short enough to read in a couple of seconds, and keep it true to the controls in
 * `GameControllerPad.tsx`. Never promise a vibration: iPhones cannot vibrate from a web page.
 */
export interface GameInstructions {
  /** One sentence: what you are trying to do. */
  goal: string;
  /** How to hold the phone when playing with motion controls. */
  hold?: string;
  /** Steps when the phone's motion sensors are live. Only for motion games. */
  motion?: string[];
  /** Steps with touch controls (the only mode for touch games, the backup mode for motion games). */
  touch: string[];
}

export const GAME_INSTRUCTIONS: Record<PartyGameId, GameInstructions> = {
  bowling: {
    goal: 'Take turns 1 at a time on the full-screen alley and knock down as many pins as you can.',
    hold: 'Hold the phone in your bowling hand, thumb on the screen. Your bowler’s arm copies your swing live on TV.',
    motion: [
      'When it is your turn, tilt the phone left or right (or tap ◀ ▶) to line up your shot.',
      'Press and hold the ball with your thumb to ready your stance.',
      'Swing your arm back, then forward, and lift your thumb at the front to let go. Twist your wrist to hook.',
    ],
    touch: [
      'When it is your turn, slide the aim bar or tap ◀ ▶ to line up your shot.',
      'Pick Left Hook, Straight or Right Hook.',
      'Swipe up on the ball to bowl. A faster swipe rolls harder.',
    ],
  },
  tennis: {
    goal: 'Toss to serve, then return the ball when it reaches your glowing ring. Good timing scores more.',
    hold: 'Hold the phone like a racket. Move right for forehand, left for backhand — the TV mirrors you live.',
    motion: [
      'When serving, flick your phone up to toss the ball, then swing at the peak for a Rocket Serve.',
      'Watch the bounce on the TV. Swing cleanly as the ball enters your glowing ring.',
      'Swing early to go cross-court, late down the line, or flick up for a High Lob.',
    ],
    touch: [
      'Tap TOSS SERVE then SMASH SERVE when it is your serve.',
      'Pick Cross Left, Center or Cross Right, then tap SWING! as the ball reaches your ring.',
      'Tap HIGH LOB SHOT to send it over their heads. Mashing locks your racket.',
    ],
  },
  archery: {
    goal: 'Hit the bullseye. 3 rounds with moving targets, wind and bonus balloons.',
    hold: 'Hold the phone upright in front of you, like looking through a bow sight.',
    motion: [
      'Tilt the phone left, right, up and down to move your crosshair on the TV.',
      'Press and hold the bowstring button to draw. Longer is stronger.',
      'Let go to shoot. Aim a little into the wind.',
    ],
    touch: [
      'Drag on the scope pad to move your crosshair on the TV.',
      'Press and hold the bowstring button to draw. Longer is stronger.',
      'Let go to shoot. Aim a little into the wind.',
    ],
  },
  golf: {
    goal: 'Get your ball closest to the pin on 3 island holes. Everyone tees off at once.',
    hold: 'Grip the phone like a golf club, thumb on the screen. The club on the TV copies your hands.',
    motion: [
      'Tilt the phone left or right to aim. Check the wind on the TV.',
      'Press and hold the club with your thumb.',
      'Swing and lift your thumb to hit. A gentle swing chips, a fast swing drives.',
    ],
    touch: [
      'Slide the aim bar left or right. Check the wind on the TV.',
      'The power meter moves up and down by itself.',
      'Tap TEE OFF when the power is where you want it.',
    ],
  },
  homerun: {
    goal: 'Step up to home plate 1 player at a time and crush pitches for massive Home Runs!',
    hold: 'Grip the phone like a bat. The bat on the TV copies your hands live (tap R or L for handedness).',
    motion: [
      'When it is your turn at bat, watch the pitcher wind up on the TV.',
      'Swing the phone smoothly through the glowing strike zone as the ball crosses home plate.',
      'Harder, better-timed swings launch 500ft Moonshots! Wait for it — early swings miss.',
    ],
    touch: [
      'When it is your turn at bat, watch the pitch zoom from the mound on the TV.',
      'Tap SWING BAT! as the ball enters the glowing strike zone.',
      'Wait for it — tapping too early misses the pitch.',
    ],
  },
  bumper: {
    goal: 'Knock everyone else off the ice. 3 rounds, and the rink keeps shrinking.',
    touch: [
      'Drag the joystick to slide around.',
      'Tap DASH BUMP to charge into a rival and knock them back.',
      'Stay away from the edge. Last one on the ice wins the round.',
    ],
  },
  coinrush: {
    goal: 'Grab more coins and gems than anyone else.',
    touch: [
      'Drag the joystick to run.',
      'Tap SPEED BOOST for a burst of speed. Bump rivals to knock their coins loose.',
      'Stay off the blue ice: it freezes you for a moment.',
    ],
  },
  tugofwar: {
    goal: 'Pull the rope over to your team’s side. 3 heats.',
    hold: 'Hold the phone in both hands like the end of a rope.',
    motion: [
      'Watch the pulsing ring on the TV.',
      'Yank the phone back towards you each time the ring glows gold.',
      'Pull on the beat. Pulling off the beat makes you slip.',
    ],
    touch: [
      'Watch the pulsing ring on the TV.',
      'Tap PULL! each time the ring glows gold.',
      'Pull on the beat. Mashing the button makes you slip.',
    ],
  },
  fishing: {
    goal: 'Land the most valuable catch before time runs out.',
    hold: 'Hold the phone like a fishing rod.',
    motion: [
      'Flick the phone forward to cast.',
      'Hold still and wait. When BITE! flashes, yank the phone up.',
      'Shake the phone to reel the fish in.',
    ],
    touch: [
      'Tap CAST LINE.',
      'Wait. When BITE! flashes, tap YANK UP! straight away.',
      'Keep tapping REEL IN! to land the fish.',
    ],
  },
  rhythm: {
    goal: 'Hit every note in time. Streaks of perfect hits multiply your score.',
    touch: [
      'Notes slide down 3 lanes on the TV.',
      'Tap LEFT, CENTER or RIGHT on your phone as a note crosses the glowing line.',
      'Keep your streak going to reach Fever mode.',
    ],
  },
  reflex: {
    goal: 'Be the fastest to react when DRAW! appears. 5 rounds.',
    hold: 'Hold the phone down by your hip and keep it still.',
    motion: [
      'Keep the phone still. Ignore the fake-outs on the TV.',
      'The moment DRAW! flashes, whip the phone upward.',
      'Moving early is a false start and you sit that round out.',
    ],
    touch: [
      'Keep your thumb ready, but do not tap yet. Ignore the fake-outs on the TV.',
      'The moment DRAW! flashes, tap the button.',
      'Tapping early is a false start and you sit that round out.',
    ],
  },
  memory: {
    goal: 'Repeat the bell pattern. It gets longer every round, for 5 rounds.',
    touch: [
      'Watch the TV: the four bells light up in order.',
      'Then tap the same bells in the same order on your phone.',
      'Finishing first is worth more. A wrong bell sends you back to the start of the pattern.',
    ],
  },
  trivia: {
    goal: 'Answer right, and answer fast. The last question is worth double.',
    touch: [
      'Read the question on the TV.',
      'Tap A, B, C or D on your phone.',
      'Faster right answers score more. Your first tap is final.',
    ],
  },
  snowball: {
    goal: 'Hit the other players with snowballs and dodge theirs.',
    touch: [
      'Drag the joystick to move. You throw in the direction you are moving.',
      'Tap THROW to launch a snowball.',
      'Hide behind the candy-cane walls. Candy canes give you a triple shot.',
    ],
  },
  sleigh: {
    goal: 'Race down the mountain and cross the finish line first.',
    hold: 'Hold the phone in both hands like a steering wheel.',
    motion: [
      'Tilt the phone left and right to steer.',
      'Drive through the candy-cane gates to charge turbo. Dodge trees and snowmen.',
      'Flick the phone up to fire your turbo once it is charged.',
    ],
    touch: [
      'Hold ◀ LEFT or RIGHT ▶ to steer.',
      'Drive through the candy-cane gates to charge turbo. Dodge trees and snowmen.',
      'Tap TURBO BOOST once it is charged.',
    ],
  },
  giftstack: {
    goal: 'Build the tallest stack of presents before time runs out.',
    touch: [
      'A present swings back and forth above your stack on the TV.',
      'Tap DROP PRESENT! when it is right over the stack.',
      'Dead centre is perfect. Off-centre drops shrink your stack, and a miss knocks it down.',
    ],
  },
  chimney: {
    goal: 'Drop presents into lit chimneys: +100 each, gold ones pay triple, smoky ones cost 40.',
    hold: 'Hold the phone in both hands like a steering wheel.',
    motion: [
      'Tilt the phone left and right to fly your sleigh.',
      'Flick the phone down when you are over a chimney to drop a present.',
      'Aim for gold chimneys. Skip the smoky Grinch ones.',
    ],
    touch: [
      'Hold ◀ LEFT or RIGHT ▶ to fly your sleigh.',
      'Tap DROP PRESENT when you are over a chimney.',
      'Aim for gold chimneys. Skip the smoky Grinch ones.',
    ],
  },
  cookie: {
    goal: 'Bake cookies that match the orders on the TV. Faster orders score more.',
    touch: [
      'Look at the order: one shape, one frosting, one topping.',
      'Tap the same three on your phone.',
      'Tap BAKE COOKIE! and move on to the next order.',
    ],
  },
  kart: {
    goal: 'Race 3 laps on the ribbon of light and finish first. No walls: do not fall off!',
    hold: 'Hold the phone in both hands like a steering wheel.',
    motion: [
      'Your kart drives by itself. Tilt the phone left and right to steer it.',
      'Stay on the ribbon. Ease off the tilt after each bend, and take the hairpin gently.',
      'Grab star shards to charge turbo, then flick the phone up to fire it on a straight.',
    ],
    touch: [
      'Your kart drives by itself. Hold ◀ LEFT or RIGHT ▶ to turn it, let go to drive straight.',
      'Stay on the ribbon. Short taps for gentle bends, a longer hold for the hairpin.',
      'Grab star shards to charge turbo, then tap TURBO BOOST on a straight.',
    ],
  },
};

export const COOP_INSTRUCTIONS: Record<CoopGameId, GameInstructions> = {
  deadsector: {
    goal: 'Clear all 4 outbreak stages and take down the Bio-Tyrant boss before your squad falls.',
    hold: 'Point the top of your phone at the TV like a light gun. Tap ZERO AIM anytime to re-center.',
    motion: [
      'Point your phone at the TV to aim your crosshair. Tap or hold the big trigger pad to shoot.',
      'Hold COVER / RELOAD when red DANGER rings flash to duck behind cover and refill your mag.',
      'Shoot glowing crates for Shotgun, SMG, Magnum & Medkits, and red barrels for chain blasts!',
    ],
    touch: [
      'Drag on the aim pad to move your crosshair on the TV. Tap FIRE to shoot (hold for SMG).',
      'Hold COVER / RELOAD when red DANGER rings flash to dodge attacks and reload your mag.',
      'Shoot glowing crates for weapons & medkits, and red fuel barrels to clear hordes fast!',
    ],
  },
  quackocalypse: {
    goal: 'Blast through the cursed 3AM mall, draft wacky mutations every wave & defeat Mega-Toaster 9000!',
    touch: [
      'Drag the joystick (or Bluetooth Left Stick) to drift around the haunted aisles.',
      'Tap or hold FIRE (R2 / A) to unleash Baguettes, Rubber Chickens & Disco Lasers!',
      'Hit BELLY-FLOP DASH (L2 / B) to dodge chaos, slam weirdos & revive downed friends!',
    ],
  },
};

export function getGameInstructions(gameId: GameId): GameInstructions {
  if (gameId in COOP_INSTRUCTIONS) {
    return COOP_INSTRUCTIONS[gameId as CoopGameId];
  }
  return GAME_INSTRUCTIONS[gameId as PartyGameId];
}
