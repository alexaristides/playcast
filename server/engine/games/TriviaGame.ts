import type { PlayerInputPacket } from '../../../shared/types.js';
import { BaseGame, clamp, randInt, safeNumber } from '../BaseGame.js';

interface TriviaQuestion {
  category: string;
  q: string;
  choices: [string, string, string, string];
  answer: number;
}

const QUESTION_BANK: TriviaQuestion[] = [
  { category: 'Christmas', q: 'Which reindeer is famous for its glowing red nose?', choices: ['Dasher', 'Rudolph', 'Comet', 'Prancer'], answer: 1 },
  { category: 'Holidays', q: 'What spicy cookie is traditionally used to build edible holiday houses?', choices: ['Oatmeal', 'Snickerdoodle', 'Gingerbread', 'Shortbread'], answer: 2 },
  { category: 'Movies', q: 'In "Home Alone", what is the young hero’s first name?', choices: ['Kevin', 'Charlie', 'Max', 'Buddy'], answer: 0 },
  { category: 'Games', q: 'Which plumber wears a red cap with an "M" on it?', choices: ['Luigi', 'Wario', 'Mario', 'Toad'], answer: 2 },
  { category: 'Winter', q: 'How many sides does a classic ice crystal snowflake always have?', choices: ['Four', 'Five', 'Six', 'Eight'], answer: 2 },
  { category: 'Music', q: 'Finish the carol: "Jingle bells, jingle bells, jingle ___"', choices: ['all the way', 'through the snow', 'every night', 'to the sleigh'], answer: 0 },
  { category: 'Sports', q: 'In 10-pin bowling, what are three strikes in a row called?', choices: ['A Hat Trick', 'A Turkey', 'A Grand Slam', 'An Eagle'], answer: 1 },
  { category: 'Movies', q: 'What is the snowman’s name in Disney’s "Frozen"?', choices: ['Sven', 'Kristoff', 'Olaf', 'Frosty'], answer: 2 },
  { category: 'Food', q: 'What cozy drink is traditionally topped with mini marshmallows in winter?', choices: ['Apple Cider', 'Hot Chocolate', 'Lemonade', 'Matcha'], answer: 1 },
  { category: 'Sports', q: 'What does a score of zero mean in Tennis?', choices: ['Goose', 'Blank', 'Love', 'Ace'], answer: 2 },
  { category: 'Animals', q: 'Which tuxedo-looking bird loves sliding on its belly in Antarctica?', choices: ['Puffin', 'Penguin', 'Albatross', 'Owl'], answer: 1 },
  { category: 'Christmas', q: 'What plant do people traditionally hang in doorways for a holiday kiss?', choices: ['Holly', 'Pinecone', 'Mistletoe', 'Ivy'], answer: 2 },
  { category: 'Movies', q: 'In the movie "Elf", what are Buddy’s 4 main food groups?', choices: ['Candy, Candy Canes, Candy Corns, Syrup', 'Cookies, Milk, Pie, Cake', 'Pizza, Pasta, Bread, Cheese', 'Hot Cocoa, Fudge, Sugar, Ice'], answer: 0 },
  { category: 'World', q: 'Which country started the tradition of decorating Christmas trees?', choices: ['France', 'Germany', 'Canada', 'Japan'], answer: 1 },
  { category: 'Science', q: 'What planet is famous for its bright giant rings?', choices: ['Mars', 'Jupiter', 'Saturn', 'Mercury'], answer: 2 },
  { category: 'Games', q: 'What is the highest single score in a standard 10-frame bowling game?', choices: ['200', '250', '300', '350'], answer: 2 },
  { category: 'Holidays', q: 'How many reindeer pull Santa’s sleigh INCLUDING Rudolph?', choices: ['7', '8', '9', '10'], answer: 2 },
  { category: 'Music', q: 'How many golden rings are given in "The Twelve Days of Christmas"?', choices: ['Three', 'Four', 'Five', 'Six'], answer: 2 },
];

/**
 * Round pacing. Six questions must ALWAYS fit inside the 65 s game clock even when somebody never
 * answers: 6 x (8.0 + 2.4) = 62.4 s. (It used to be 6 x 11.4 = 68.4 s, so one idle phone meant the
 * 2x final question was cut off by the clock and never scored.)
 */
const QUESTION_COUNT = 6;
export const TRIVIA_QUESTION_SECONDS = 8.0;
export const TRIVIA_REVEAL_SECONDS = 2.4;

interface QuizPlayer {
  playerId: string;
  picked: number | null;
  pickedAt: number;
  correctCount: number;
  streak: number;
}

export class TriviaGame extends BaseGame {
  private questions: TriviaQuestion[] = [];
  private qIdx = 0;
  private quizPhase: 'question' | 'reveal' = 'question';
  private phaseTimer = TRIVIA_QUESTION_SECONDS;
  private quizPlayers: Record<string, QuizPlayer> = {};

  protected onInit(): void {
    const shuffled = [...QUESTION_BANK].sort(() => Math.random() - 0.5);
    this.questions = shuffled.slice(0, QUESTION_COUNT);
    for (const p of this.players) {
      this.quizPlayers[p.id] = {
        playerId: p.id,
        picked: null,
        pickedAt: 0,
        correctCount: 0,
        streak: 0,
      };
    }
    this.startQuestion(0);
  }

  private startQuestion(idx: number): void {
    this.qIdx = idx;
    this.quizPhase = 'question';
    this.phaseTimer = TRIVIA_QUESTION_SECONDS;
    for (const qp of Object.values(this.quizPlayers)) {
      qp.picked = null;
      qp.pickedAt = 0;
      this.playerStatus[qp.playerId] = idx === this.questions.length - 1 ? '2x FINAL QUESTION!' : `Question ${idx + 1}/6`;
    }
    this.hudMessage =
      idx === this.questions.length - 1
        ? '⭐ FINAL QUESTION — DOUBLE POINTS!! ⭐'
        : `Question ${idx + 1} of ${this.questions.length} · ${this.questions[idx].category}`;
    this.emitSound('bell');
  }

  protected onInput(playerId: string, packet: PlayerInputPacket): void {
    if (this.quizPhase !== 'question') return;
    if (packet.type !== 'answer' && packet.type !== 'action') return;
    const qp = this.quizPlayers[playerId];
    if (!qp || qp.picked !== null) return;

    qp.picked = clamp(Math.round(safeNumber(packet.choice, 0)), 0, 3);
    qp.pickedAt = this.phaseTimer;
    this.playerStatus[playerId] = 'Answer Locked! 🔒';
    this.emitSound('pop');
  }

  protected onTick(dt: number): void {
    this.phaseTimer -= dt;

    if (this.quizPhase === 'question') {
      // Only phones that are actually connected can hold the question open: a dropped phone
      // must not make every question run to the full timer.
      const waitingOn = Object.values(this.quizPlayers).filter((q) => this.playerMap.get(q.playerId)?.connected !== false);
      const allAnswered = waitingOn.length > 0 && waitingOn.every((q) => q.picked !== null);
      if (allAnswered || this.phaseTimer <= 0) {
        this.revealAnswer();
      }
      return;
    }

    if (this.quizPhase === 'reveal' && this.phaseTimer <= 0) {
      if (this.qIdx + 1 >= this.questions.length) {
        this.forceFinish();
      } else {
        this.startQuestion(this.qIdx + 1);
      }
    }
  }

  private revealAnswer(): void {
    this.quizPhase = 'reveal';
    this.phaseTimer = TRIVIA_REVEAL_SECONDS;
    const q = this.questions[this.qIdx];
    const mult = this.qIdx === this.questions.length - 1 ? 2 : 1;
    let rightCount = 0;

    for (const qp of Object.values(this.quizPlayers)) {
      if (qp.picked === q.answer) {
        rightCount += 1;
        qp.correctCount += 1;
        qp.streak += 1;
        const pts = Math.round((80 + qp.pickedAt * 8) * mult);
        this.addScore(qp.playerId, pts);
        this.playerStatus[qp.playerId] = `CORRECT! +${pts} ✅`;
      } else {
        qp.streak = 0;
        this.playerStatus[qp.playerId] = `Answer: ${q.choices[q.answer]}`;
      }
    }
    this.hudMessage = `Answer: ${q.choices[q.answer]} (${rightCount}/${this.players.length} right!)`;
    this.emitSound(rightCount > 0 ? 'cheer' : 'wrong');
  }

  protected onBotStep(botId: string, _dt: number, pulse: boolean): void {
    if (this.quizPhase !== 'question' || !pulse) return;
    const qp = this.quizPlayers[botId];
    if (!qp || qp.picked !== null) return;
    if (this.phaseTimer < TRIVIA_QUESTION_SECONDS - 1.5 && Math.random() < 0.45) {
      const q = this.questions[this.qIdx];
      const choice = Math.random() < 0.72 ? q.answer : randInt(0, 3);
      this.handleInput(botId, { type: 'answer', choice });
    }
  }

  protected onFinish(): void {
    // Safety net: if the game clock ever expires while a question is still open (heavy lag, a
    // shortened test duration), the answers already locked in are still scored.
    if (this.quizPhase === 'question') this.revealAnswer();
  }

  protected getPlayerStatText(playerId: string): string {
    const qp = this.quizPlayers[playerId];
    return `${this.scores[playerId] ?? 0} pts · ${qp?.correctCount ?? 0}/${this.questions.length} Correct`;
  }

  protected serializeState(): Record<string, unknown> {
    const q = this.questions[this.qIdx];
    return {
      questionNumber: this.qIdx + 1,
      totalQuestions: this.questions.length,
      isDouble: this.qIdx === this.questions.length - 1,
      quizPhase: this.quizPhase,
      phaseTimer: Number(Math.max(0, this.phaseTimer).toFixed(1)),
      category: q.category,
      question: q.q,
      choices: q.choices,
      correctIndex: this.quizPhase === 'reveal' ? q.answer : null,
      players: this.players.map((p) => {
        const qp = this.quizPlayers[p.id];
        return {
          playerId: p.id,
          name: p.name,
          color: p.color,
          avatarId: p.avatarId,
          answered: qp.picked !== null,
          picked: this.quizPhase === 'reveal' ? qp.picked : null,
          isCorrect: this.quizPhase === 'reveal' ? qp.picked === q.answer : null,
        };
      }),
    };
  }
}
