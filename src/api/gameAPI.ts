/* ANTI-CHEAT: the dice rolls and the whole scoring validation are executed
 * on the server now (see backend/anticheatGameAPI.js). The browser only
 * decides WHICH dice to keep and WHICH category to use - the server returns
 * the authoritative dice / points / boards. */

type GameApiResponse = {
  ok?: boolean;
  error?: string;
  [key: string]: unknown;
};

const gameBaseUrl = "https://highscore.fabdev.de";

async function postGame<T extends GameApiResponse>(
  path: string,
  body: Record<string, unknown>,
): Promise<T | null> {
  try {
    const response = await fetch(gameBaseUrl + path, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });
    if (!response.ok) {
      return null;
    }
    const data: T = await response.json();
    if (!data || data.ok !== true) {
      return null;
    }
    return data;
  } catch (error) {
    console.error("Error:", error);
    return null;
  }
}

export async function startGame(
  playerNames: string[],
): Promise<{ gameId: string; token: string } | null> {
  const data = await postGame<{
    ok?: boolean;
    gameId?: string;
    token?: string;
  }>("/game/start", { playerNames });
  if (
    !data || typeof data.gameId !== "string" || typeof data.token !== "string"
  ) {
    return null;
  }
  return { gameId: data.gameId, token: data.token };
}

export async function rollDice(
  gameId: string,
  token: string,
  keep: boolean[],
): Promise<{ dice: number[]; rollCount: number } | null> {
  const data = await postGame<{
    ok?: boolean;
    dice?: number[];
    rollCount?: number;
  }>("/game/roll", { gameId, token, keep });
  if (!data || !Array.isArray(data.dice) || data.dice.length !== 5) {
    return null;
  }
  const dice = data.dice.map(Number);
  if (dice.some((d) => !Number.isInteger(d) || d < 1 || d > 6)) {
    return null;
  }
  return { dice, rollCount: Number(data.rollCount) };
}

export async function scoreCategory(
  gameId: string,
  token: string,
  choice: number,
): Promise<{
  points: number;
  board: Array<[string, number]>;
  playerOnTurn: number;
  finished: boolean;
  endScores: Array<[string, number]> | null;
} | null> {
  const data = await postGame<{
    ok?: boolean;
    points?: number;
    board?: Array<[string, number]>;
    playerOnTurn?: number;
    finished?: boolean;
    endScores?: Array<[string, number]> | null;
  }>("/game/score", { gameId, token, choice });
  if (
    !data ||
    typeof data.points !== "number" ||
    !Array.isArray(data.board) ||
    typeof data.playerOnTurn !== "number" ||
    typeof data.finished !== "boolean"
  ) {
    return null;
  }
  return {
    points: Number(data.points),
    board: data.board.map((entry): [string, number] => [
      String(entry[0]),
      Number(entry[1]),
    ]),
    playerOnTurn: Number(data.playerOnTurn),
    finished: data.finished,
    endScores: Array.isArray(data.endScores)
      ? data.endScores.map((entry): [string, number] => [
          String(entry[0]),
          Number(entry[1]),
        ])
      : null,
  };
}

export type GameState = {
  dice: number[] | null;
  turnRolls: number;
  playerOnTurn: number;
  boards: Array<[string, number]>[];
  finished: boolean;
  endScores: Array<[string, number]> | null;
};

// Resync after a dropped connection: the server is the source of truth.
export async function getGameState(
  gameId: string,
  token: string,
): Promise<GameState | null> {
  try {
    const params = new URLSearchParams({ gameId, token });
    const response = await fetch(gameBaseUrl + "/game/state?" + params);
    if (!response.ok) {
      return null;
    }
    const data = await response.json();
    if (!data || data.ok !== true) {
      return null;
    }
    return data as GameState;
  } catch (error) {
    console.error("Error:", error);
    return null;
  }
}

export async function resetGame(
  gameId: string,
  token: string,
): Promise<boolean> {
  const data = await postGame("/game/reset", { gameId, token });
  return data !== null;
}

export async function submitGame(
  gameId: string,
  token: string,
  name: string,
  claimedPoints: number,
): Promise<
  {
    scores: Array<[string, number]>;
    saved: { name: string; points: number; date: number };
  } | null
> {
  const data = await postGame<{
    ok?: boolean;
    scores?: Array<[string, number]>;
    saved?: { name?: string; points?: number; date?: number };
  }>("/game/submit", { gameId, token, name, claimedPoints });
  if (
    !data ||
    !Array.isArray(data.scores) ||
    !data.saved ||
    typeof data.saved.name !== "string" ||
    typeof data.saved.points !== "number"
  ) {
    return null;
  }
  return {
    scores: data.scores.map((entry): [string, number] => [
      String(entry[0]),
      Number(entry[1]),
    ]),
    saved: {
      name: data.saved.name,
      points: Number(data.saved.points),
      date: Number(data.saved.date),
    },
  };
}
