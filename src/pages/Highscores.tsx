import { useQuery } from "@tanstack/react-query";
import { getAllHighscores } from "../api/highscoreAPI";
import "../styles/custom.css";

import { useNavigate } from "react-router-dom";
import { useLanguageStore } from "../store/LanguageStore";
import { useEffect, useState } from "react";

import HallOfFame from "../components/HallOfFame";
import Footer from "../components/Footer";
import { useHighscoreStore } from "../store/HighscoreStore";

export default function Highscores() {
  const { lang } = useLanguageStore();
  const navigate = useNavigate();

  const {
    localHighscores,
    setLocalHighscores, // Das war vorher im GameStore
    currentHighscores,
    setHighscores,
    allTimeChampion,
  } = useHighscoreStore();
  // Lade lokale Scores beim Öffnen der Seite
  useEffect(() => {
    const storedLocalHighscores = localStorage.getItem("highscoreList");
    if (storedLocalHighscores) {
      setLocalHighscores(JSON.parse(storedLocalHighscores));
    }
  }, [setLocalHighscores]);

  // --- ONLINE DATEN (React Query & HighscoreStore) ---
  const { data: onlineData } = useQuery({
    queryKey: ["highscores"],
    queryFn: getAllHighscores,
  });

  // Synchronisiere Online-Daten in den Store
  useEffect(() => {
    if (onlineData) {
      setHighscores(onlineData);
    }
  }, [onlineData, setHighscores]);

  // --- STATUS & LOGIK ---
  // Scores werden seit v1.0 serverseitig validiert direkt nach dem Spiel
  // über /game/submit gespeichert - der manuelle "online speichern"-Button
  // für lokale Ergebnisse entfällt.
  const [restIsVisible, setRestIsVisible] = useState(false);

  const resetLocalHighscore = () => {
    localStorage.removeItem("highscoreList");
    setLocalHighscores([]); // Setzt die lokale Liste zurück
  };

  return (
    <>
      <div>
        <div className="m-2 grid grid-cols-3 bg-blue-200 p-2 text-center text-3xl lg:m-auto lg:w-4/5">
          <h3 className="col-start-2">{lang.highscores}</h3>

          <button
            onClick={() => navigate("/")}
            className="col-start-3 w-fit cursor-pointer place-self-end rounded bg-blue-400 p-2 shadow-2xl hover:bg-blue-500 md:place-self-center"
          >
            <img src="/fiveOfAKindReact/arrow-back.svg" alt="" />
          </button>
        </div>
        <div className="m-2 grid grid-cols-5 bg-yellow-200 p-2 text-center text-2xl lg:m-auto lg:w-4/5">
          <h3>👑 </h3>
          <h3 className="col-span-3 text-center">
            {" "}
            {allTimeChampion ? (
              <>
                Alltime Champion: {allTimeChampion.name}{" "}
                {allTimeChampion.points} {lang.points}
              </>
            ) : (
              lang.alltimeNotYetDetermined
            )}
          </h3>
          <h3> 👑</h3>
        </div>

      </div>

      <div className={`m-2 grid gap-2 md:m-auto md:w-4/5 md:grid-cols-3`}>
        {/* --- LOKALE BESTENLISTE --- */}
        <div className="flex max-h-full min-w-fit flex-col justify-start overflow-y-scroll text-center">
          <div className="grid grid-cols-3 bg-green-300 text-xl">
            <h2 className="col-start-2">{lang.locale}</h2>
            <button
              onClick={() => resetLocalHighscore()}
              className="col-start-3 w-fit place-self-end rounded bg-red-400 px-4 text-start hover:bg-red-500"
            >
              <img src="/fiveOfAKindReact/trash.svg" alt="" />
            </button>
          </div>{" "}
          <ol className="list-decimal bg-slate-300 p-2">
            {localHighscores.map((score, index) => (
              <li
                key={score.name + score.points + index}
                className={
                  index % 2 == 0
                    ? "grid grid-cols-3 justify-between bg-blue-300 p-1"
                    : "grid grid-cols-3 justify-between bg-blue-400 p-1"
                }
              >
                <p className="text-start font-bold">{index + 1}.</p>{" "}
                <p className="text-start"> {score.name} </p>
                <p className="font-bold">
                  {" "}
                  {score.points} {lang.points}{" "}
                </p>
              </li>
            ))}
          </ol>
        </div>

        {/* --- ONLINE WOCHEN-BESTENLISTE --- */}
        <div className="flex max-h-full min-w-fit flex-col justify-start overflow-y-scroll text-center">
          <h2 className="bg-green-300 text-xl">{lang.weeklyHighscore}</h2>
          <ol className="list-decimal bg-slate-300 p-2">
            {currentHighscores.slice(0, 10).map((score, index) => (
              <li
                key={score.token || `${score.name}-${score.points}-${index}`}
                className={
                  index % 2 === 0
                    ? "grid grid-cols-3 justify-between bg-blue-300 p-2"
                    : "grid grid-cols-3 justify-between bg-blue-400 p-2"
                }
              >
                <div className="flex justify-between">
                  <p className="text-start font-bold">{index + 1}. </p>
                  {index === 0 && (
                    <img
                      src="/fiveOfAKindReact/crown.svg"
                      className="pr-2"
                      alt="Crown"
                    />
                  )}
                </div>

                <p className="scrollbar-thin line-clamp-2 overflow-y-auto text-start">
                  {score.name}
                </p>

                <p className="font-bold">
                  {score.points} {lang.points}
                </p>
              </li>
            ))}

            {/* --- "UND DIE ANDEREN" --- */}
            <li
              className="flex cursor-pointer justify-between p-2 duration-300 ease-in-out hover:bg-slate-400"
              onClick={() => setRestIsVisible(!restIsVisible)}
            >
              {lang.theOthers}{" "}
              {restIsVisible ? (
                <img src="/fiveOfAKindReact/chevron-compact-up.svg" alt="" />
              ) : (
                <img src="/fiveOfAKindReact/chevron-compact-down.svg" alt="" />
              )}
            </li>

            {restIsVisible
              ? currentHighscores.slice(10).map((score, index) => (
                  <li
                    key={
                      score.token || `${score.name}-${score.points}-${index}`
                    }
                    className={
                      index % 2 == 0
                        ? "grid grid-cols-3 justify-between bg-blue-300 p-2"
                        : "grid grid-cols-3 justify-between bg-blue-400 p-2"
                    }
                  >
                    <p className="text-start font-bold">{index + 11}. </p>{" "}
                    <div className="flex justify-between">
                      <p className="scrollbar-thin line-clamp-1 overflow-y-auto text-start">
                        {" "}
                        {score.name}{" "}
                      </p>
                    </div>
                    <p className="font-bold">
                      {" "}
                      {score.points} {lang.points}
                    </p>{" "}
                  </li>
                ))
              : null}
          </ol>
        </div>
        <div>
          <HallOfFame></HallOfFame>
        </div>
      </div>

      <Footer></Footer>
    </>
  );
}
