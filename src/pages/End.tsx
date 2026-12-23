import { useNavigate } from "react-router-dom";
import { useGameStore } from "../store/GameStore";
import { useLanguageStore } from "../store/LanguageStore";
import { gameIsFinished } from "../game/game";
import { submitGame, resetGame } from "../api/gameAPI";
import { useEffect, useRef, useState } from "react";
import { Score } from "../api/highscoreAPI";
import { sendToast } from "../utils/utils";
import { useDiceStore } from "../store/Dicestore";
import Footer from "../components/Footer";
import { useHighscoreStore } from "../store/HighscoreStore";

export default function End() {
  const { lang } = useLanguageStore();
  const {
    setNumberOfRound,
    setPlayerOnTurn,
    setScoreBoardPlayer1,
    setScoreBoardPlayer2,
    setScoreBoardPlayer3,
    setScoreBoardPlayer4,
    endScores,
    gameSessionId,
    gameToken,
  } = useGameStore();

  const {
    dice1keep,
    dice2keep,
    dice3keep,
    dice4keep,
    dice5keep,
    toggleDice1Keep,
    toggleDice2Keep,
    toggleDice3Keep,
    toggleDice4Keep,
    toggleDice5Keep,
  } = useDiceStore();

  // --- NEU: Lokale Scores aus dem HighscoreStore ---
  const { localHighscores, setLocalHighscores } = useHighscoreStore();

  const navigate = useNavigate();

  const [saved, setSaved] = useState(false);
  const autoSubmitStarted = useRef(false);

  // ANTI-CHEAT: the server verifies that the game was REALLY played and
  // recomputes the totals from its own boards. A spoofed client score is
  // ignored. Since v1.0 the submission happens automatically when the
  // end screen appears - no manual save button anymore.
  useEffect(() => {
    if (autoSubmitStarted.current || !endScores) return;
    autoSubmitStarted.current = true;

    const winner = gameIsFinished(endScores)[0];
    if (!winner) return;

    (async () => {
      const result = await submitGame(
        gameSessionId,
        gameToken,
        winner[0],
        winner[1],
      );
      if (!result) {
        sendToast(lang.serverProblem, 3000);
        return;
      }
      const tempScore: Score = {
        name: result.saved.name,
        points: result.saved.points,
        isSend: false,
        date: new Date(result.saved.date),
      };

      // Hinzufügen zur lokalen Liste
      const updatedLocalList = [...localHighscores, tempScore].sort(
        (a, b) => b.points - a.points,
      );
      setLocalHighscores(updatedLocalList);
      localStorage.setItem("highscoreList", JSON.stringify(updatedLocalList));

      setSaved(true);
      sendToast(lang.saved, 3000);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [endScores]);

  const prepareEndscores = () => {
    const endscoresSorted = gameIsFinished(endScores);
    return endscoresSorted.map(([player, score], index) => (
      <li
        key={index}
        className={
          index % 2 == 0
            ? "flex justify-between bg-blue-300 p-1 lg:p-2"
            : "flex justify-between bg-blue-400 p-1 lg:p-2"
        }
      >
        <div>
          {index + 1}. {`${player} => ${score} ${lang.points}`}
        </div>{" "}
        {index === 0 && saved ? (
          <p className="p-2 text-xs">{lang.saved}</p>
        ) : null}
      </li>
    ));
  };

  const handleRevenge = () => {
    resetRound();
    navigate("/game");
  };

  const handleBackToMainMenu = () => {
    resetRound();
    navigate("/");
  };

  const resetRound = () => {
    setScoreBoardPlayer1(new Map<string, number>());
    setScoreBoardPlayer2(new Map<string, number>());
    setScoreBoardPlayer3(new Map<string, number>());
    setScoreBoardPlayer4(new Map<string, number>());
    setNumberOfRound(0);
    setPlayerOnTurn(1);
    if (dice1keep) {
      toggleDice1Keep();
    }
    if (dice2keep) {
      toggleDice2Keep();
    }
    if (dice3keep) {
      toggleDice3Keep();
    }
    if (dice4keep) {
      toggleDice4Keep();
    }
    if (dice5keep) {
      toggleDice5Keep();
    }
    // ANTI-CHEAT: also clear the server-side session state
    resetGame(gameSessionId, gameToken);
  };

  return (
    <div>
      <div className="m-auto mb-4 mt-8 w-full rounded bg-blue-200 p-4 md:w-1/2">
        <h2 className="text-center">{lang.endscore}</h2>
        <ol className="list-decimal p-2">{prepareEndscores()}</ol>
      </div>
      <div className="m-auto mb-2 w-5/6 bg-slate-300 p-2 text-center text-sm md:w-2/3">
        <p>{lang.endgameText}</p>
      </div>
      <div className="flex flex-col justify-center gap-8">
        <button
          onClick={handleRevenge}
          className="m-auto w-32 cursor-pointer rounded bg-blue-400 p-2 text-center shadow-xl hover:bg-blue-500"
        >
          {lang.revenge}
        </button>
        <button
          onClick={handleBackToMainMenu}
          className="m-auto w-32 cursor-pointer rounded bg-blue-400 p-2 text-center shadow-xl hover:bg-blue-500"
        >
          {lang.mainMenu}
        </button>
      </div>
      <Footer></Footer>
    </div>
  );
}
