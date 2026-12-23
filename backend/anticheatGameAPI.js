/* eslint-disable */
/* ====================================================================
 * "5 of a Kind" - ANTI-CHEAT Game API (Node.js / Express)
 * --------------------------------------------------------------------
 * The browser is NOT the source of truth anymore. The only things the
 * browser can decide are:
 *   - WHICH dice to keep            (POST /game/roll)
 *   - WHICH category to play        (POST /game/score)
 * Everything else (dice values via CSPRNG, score calculation, turn
 * order, finish detection, highscore entries) is computed HERE on the
 * server. A modified / spoofed frontend cannot influence it.
 *
 * INTEGRATION - into your existing index.js:
 *
 *   import { attachAnticheatRoutes } from "./anticheatGameAPI.js";
 *   ...
 *   // once, directly after app.use(bodyParser.json()):
 *   attachAnticheatRoutes(app, (saved, token) => {
 *     // "saved" = { name, points, date } - SERVER validated score
 *     addNewScoreToDB({ name: saved.name, points: saved.points, token });
 *     // optional, so GET /highscores shows it right away:
 *     // highscores.push({ name: saved.name, points: saved.points, token, date: saved.date });
 *   });
 *
 * ENDPOINTS (used by the frontend src/api/gameAPI.ts, baseUrl
 * "https://highscore.fabdev.de"):
 *
 *   POST /game/start   { playerNames }
 *       -> { ok, gameId, token }
 *   POST /game/roll    { gameId, token, keep: boolean[5] }
 *       -> { ok, dice: number[5], rollCount }
 *   POST /game/score   { gameId, token, choice: 1..13 }
 *       -> { ok, points, board, playerOnTurn, finished, endScores }
 *   POST /game/reset   { gameId, token }
 *       -> { ok }
 *   POST /game/submit  { gameId, token, name, claimedPoints }
 *       -> { ok, scores, saved }
 * ==================================================================== */

import crypto from "node:crypto";

/* ---------------- sessions ---------------- */

const sessions = new Map(); // gameId -> session state
const MAX_SESSIONS = 1000;
const SESSION_EXPIRY_MS = 12 * 60 * 60 * 1000; // 12 hours

function cleanupSessions() {
  const now = Date.now();
  for (const [id, session] of sessions) {
    if (now - session.createdAt > SESSION_EXPIRY_MS) {
      sessions.delete(id);
    }
  }
  while (sessions.size > MAX_SESSIONS) {
    const oldestId = sessions.keys().next().value;
    if (oldestId === undefined) break;
    sessions.delete(oldestId);
  }
}

function isSameSecret(expected, given) {
  if (typeof expected !== "string" || typeof given !== "string") return false;
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(given, "utf8");
  // constant-time comparison to avoid timing attacks on the token
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function findValidSession(gameId, token) {
  if (typeof gameId !== "string") return null;
  const session = sessions.get(gameId);
  if (!session) return null;
  if (!isSameSecret(session.token, token)) return null;
  return session;
}

function createSession(playerNames) {
  if (!Array.isArray(playerNames)) return null;
  const names = playerNames
    .map((name) => String(name).slice(0, 30))
    .filter((name) => name.length > 0)
    .slice(0, 4);
  if (names.length < 1 || names.length > 4) return null;

  cleanupSessions();

  const gameId = crypto.randomBytes(12).toString("hex");
  const token = crypto.randomBytes(24).toString("hex");
  sessions.set(gameId, {
    token,
    createdAt: Date.now(),
    playerNames: names,
    boards: names.map(() => new Map()),
    playerOnTurn: 1, // 1-based, same as the frontend store
    dice: null,
    turnRolls: 0,
    submitted: false,
  });

  cleanupSessions();
  return { gameId, token };
}

/* ---------------- CSPRNG dice (no modulo bias) ---------------- */

function rollDie() {
  // 252 = 42 * 6 -> reject bytes 252..255 so every face has equal chance
  let byte;
  do {
    byte = crypto.randomBytes(1)[0];
  } while (byte >= 252);
  return (byte % 6) + 1;
}

/* ---------------- scoring rules, identical to src/game/calculatePoints.ts ---------------- */

function ofAKindCalculator(number, dicesToCheck) {
  let pointsForReturn = 0;
  for (let face = 1; face <= 6; face += 1) {
    if (dicesToCheck.filter((e) => e === face).length >= number) {
      if (number === 5) {
        return 50; // Yahtzee
      }
      pointsForReturn = dicesToCheck.reduce((a, b) => a + b);
    }
  }
  return pointsForReturn;
}

function fullHouseCalculator(dicesToCheck) {
  const countOfDices = [1, 2, 3, 4, 5, 6].map(
    (face) => dicesToCheck.filter((e) => e === face).length,
  );
  if (countOfDices.includes(3) && countOfDices.includes(2)) {
    return 25;
  }
  return 0;
}

function straightCalculator(max, dices) {
  const pairs = [
    [1, 2],
    [2, 3],
    [3, 4],
    [4, 5],
    [5, 6],
  ];
  let straightIndex = 0;
  let pointsForReturn = 0;
  for (const pair of pairs) {
    const included = dices.includes(pair[0]) && dices.includes(pair[1]);
    if (included) {
      straightIndex += 1;
      if (max === 3 && straightIndex === 3) {
        pointsForReturn = 30; // small straight
      }
      if (max === 4 && straightIndex === 4) {
        pointsForReturn = 40; // large straight
      }
    } else {
      straightIndex = 0;
    }
  }
  return pointsForReturn;
}

function computePoints(choice, dice) {
  if (choice <= 6) {
    const points = dice.filter((e) => e === choice);
    return points.length !== 0 ? points.reduce((a, b) => a + b) : 0;
  }
  switch (choice) {
    case 7:
      return ofAKindCalculator(3, dice);
    case 8:
      return ofAKindCalculator(4, dice);
    case 9:
      return fullHouseCalculator(dice);
    case 10:
      return straightCalculator(3, dice);
    case 11:
      return straightCalculator(4, dice);
    case 12:
      return ofAKindCalculator(5, dice);
    case 13:
      return dice.reduce((a, b) => a + b);
    default:
      return null;
  }
}

// Same totals as game.ts checkIfFinished: upper + lower + 35 bonus if upper >= 63
function boardTotal(board) {
  let pointsUpper = 0;
  let pointsLower = 0;
  for (const [key, value] of board.entries()) {
    if (Number(key) <= 6) {
      pointsUpper += value;
    } else {
      pointsLower += value;
    }
  }
  return pointsUpper + pointsLower + (pointsUpper >= 63 ? 35 : 0);
}

function computeEndScores(session) {
  const scores = [];
  for (let p = 0; p < session.playerNames.length; p += 1) {
    scores.push([session.playerNames[p], boardTotal(session.boards[p])]);
  }
  scores.sort((a, b) => b[1] - a[1]);
  return scores;
}

/* ====================================================================
 * HOOK: hand your storage callback to attachAnticheatRoutes:
 *
 *   attachAnticheatRoutes(app, (saved, token) => {
 *     addNewScoreToDB({ name: saved.name, points: saved.points, token });
 *   });
 *
 * The browser can no longer inject fake scores: /game/submit is the
 * only entry point and its values are recomputed from the server boards.
 * ==================================================================== */

let saveScoreSink = (saved, token) => {
  console.log("[anti-cheat] validated highscore:", JSON.stringify(saved));
};

async function storeValidatedScore(saved, session) {
  await saveScoreSink(saved, session.token);
}

/* ---------------- route handlers ---------------- */

function handleStart(req, res) {
  try {
    const created = createSession(req.body && req.body.playerNames);
    if (!created) {
      res.status(400).json({ ok: false, error: "invalid playerNames" });
      return;
    }
    res.json({ ok: true, gameId: created.gameId, token: created.token });
  } catch (error) {
    res.status(500).json({ ok: false, error: String(error) });
  }
}

function handleRoll(req, res) {
  try {
    const body = req.body || {};
    const session = findValidSession(body.gameId, body.token);
    if (!session) {
      res.status(403).json({ ok: false, error: "invalid session" });
      return;
    }
    if (session.turnRolls >= 3) {
      res.status(400).json({ ok: false, error: "no rolls left" });
      return;
    }

    const keep = normalizeKeep(body.keep);
    if (session.dice === null || session.turnRolls === 0) {
      // first roll of the turn: everything gets rolled
      session.dice = [rollDie(), rollDie(), rollDie(), rollDie(), rollDie()];
    } else {
      // only dice the player did NOT keep are rerolled - server side!
      session.dice = session.dice.map((value, index) =>
        keep[index] ? value : rollDie(),
      );
    }
    session.turnRolls += 1;

    res.json({
      ok: true,
      dice: session.dice,
      rollCount: session.turnRolls,
    });
  } catch (error) {
    res.status(500).json({ ok: false, error: String(error) });
  }
}

function normalizeKeep(keep) {
  if (!Array.isArray(keep)) return [false, false, false, false, false];
  return [0, 1, 2, 3, 4].map((index) => keep[index] === true);
}

function handleScore(req, res) {
  try {
    const body = req.body || {};
    const session = findValidSession(body.gameId, body.token);
    if (!session) {
      res.status(403).json({ ok: false, error: "invalid session" });
      return;
    }

    const choice = Number(body.choice);
    if (!Number.isInteger(choice) || choice < 1 || choice > 13) {
      res.status(400).json({ ok: false, error: "invalid choice" });
      return;
    }
    // the player must have rolled at least once this turn
    if (session.dice === null || session.turnRolls < 1) {
      res.status(400).json({ ok: false, error: "must roll first" });
      return;
    }

    const board = session.boards[session.playerOnTurn - 1];
    if (board.has(String(choice))) {
      res.status(400).json({ ok: false, error: "already filled" });
      return;
    }

    // the points come from the SERVER dice, never from client values
    const points = computePoints(choice, session.dice);
    if (points === null) {
      res.status(400).json({ ok: false, error: "invalid choice" });
      return;
    }

    board.set(String(choice), points);
    session.dice = null;
    session.turnRolls = 0;

    const finished = session.boards.every((entry) => entry.size === 13);
    if (finished) {
      session.endScores = computeEndScores(session);
    } else {
      session.playerOnTurn =
        session.playerOnTurn < session.playerNames.length
          ? session.playerOnTurn + 1
          : 1;
    }

    res.json({
      ok: true,
      points,
      board: [...board.entries()],
      playerOnTurn: session.playerOnTurn,
      finished,
      endScores: finished ? session.endScores : null,
    });
  } catch (error) {
    res.status(500).json({ ok: false, error: String(error) });
  }
}

function handleReset(req, res) {
  try {
    const body = req.body || {};
    const session = findValidSession(body.gameId, body.token);
    if (!session) {
      res.status(403).json({ ok: false, error: "invalid session" });
      return;
    }
    session.boards.forEach((board) => board.clear());
    session.playerOnTurn = 1;
    session.dice = null;
    session.turnRolls = 0;
    session.submitted = false;
    delete session.endScores;
    res.json({ ok: true });
  } catch (error) {
    res.status(500).json({ ok: false, error: String(error) });
  }
}

async function handleSubmit(req, res) {
  try {
    const body = req.body || {};
    const session = findValidSession(body.gameId, body.token);
    if (!session) {
      res.status(403).json({ ok: false, error: "invalid session" });
      return;
    }

    // only a game that was REALLY played on the server may submit:
    // every player needs all 13 categories on the SERVER boards
    const finished = session.boards.every((entry) => entry.size === 13);
    if (!finished) {
      res.status(403).json({ ok: false, error: "game not finished" });
      return;
    }
    if (session.submitted) {
      res.status(400).json({ ok: false, error: "already submitted" });
      return;
    }
    session.submitted = true;

    // claimedPoints from the browser is IGNORED - the totals are
    // recomputed from the validated boards (incl. the +35 bonus)
    const scores = computeEndScores(session);
    const winner = scores[0];
    const saved = { name: winner[0], points: winner[1], date: Date.now() };

    await storeValidatedScore(saved, session);

    res.json({ ok: true, scores, saved });
  } catch (error) {
    res.status(500).json({ ok: false, error: String(error) });
  }
}

/* ---------------- entry point ---------------- */

function attachAnticheatRoutes(app, saveScore) {
  if (saveScore) {
    saveScoreSink = saveScore;
  }
  app.post("/game/start", handleStart);
  app.post("/game/roll", handleRoll);
  app.post("/game/score", handleScore);
  app.post("/game/reset", handleReset);
  app.post("/game/submit", handleSubmit);
}

export { attachAnticheatRoutes };
