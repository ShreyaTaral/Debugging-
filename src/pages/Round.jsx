import { useEffect, useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import Monster from "../Monster";
import "./round.css";

export const load = (level) =>
  JSON.parse(sessionStorage.getItem(`L${level}:${sessionStorage.getItem("team")}`));

// One screen used by all three levels. MCQ if the question has options, else a code editor.
export default function Round({ level, questions, seconds, next }) {
  const navigate = useNavigate();
  const [round, setRound] = useState(() => load(level)); // null until Start is pressed
  const [left, setLeft] = useState(seconds);
  const [caught, setCaught] = useState(false);
  const item = round && questions[round.index];
  const done = round && round.index >= questions.length;

  const save = (data) => {
    sessionStorage.setItem(`L${level}:${sessionStorage.getItem("team")}`, JSON.stringify(data));
    setRound(data);
  };
  const deadline = () => Date.now() + seconds * 1000;
  const value = item ? round.answers[round.index] ?? (item.options ? "" : item.code) : "";
  const answer = (v) => {
    const answers = [...round.answers];
    answers[round.index] = v;
    save({ ...round, answers });
  };

  function submit() {
    const answers = [...round.answers];
    answers[round.index] = value;
    setLeft(seconds);
    save({ index: round.index + 1, deadline: deadline(), answers });
  }

  useEffect(() => {
    if (done) navigate(next, { replace: true });
  }, [done]);

  useEffect(() => {
    if (!item) return;
    const timer = setInterval(() => {
      const s = Math.max(0, Math.ceil((round.deadline - Date.now()) / 1000));
      setLeft(s);
      if (s === 0) setCaught(true);
    }, 200);
    return () => clearInterval(timer);
  }, [round]);

  useEffect(() => {
    if (!caught) return;
    const timeout = setTimeout(() => {
      setCaught(false);
      submit();
    }, 2500);
    return () => clearTimeout(timeout);
  }, [caught]);

  if (level > 1 && !load(level - 1)) return <Navigate to="/level1" replace />;

  if (!round) return (
    <section className="card">
      <h2>Level {level}</h2>
      <p>{questions.length} questions, {seconds < 60 ? `${seconds} seconds` : `${seconds / 60} minutes`} each.</p>
      <button onClick={() => save({ index: 0, deadline: deadline(), answers: [] })}>Start Level {level}</button>
    </section>
  );
  if (done) return null;

  const clock = seconds < 60 ? left : `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;

  return (
    <>
      {caught && <Monster />}
      <section className={`card ${left <= 10 ? "danger" : ""} ${item.options ? "" : "wide"}`}>
        <header className="top">
          <p>Level {level}, question {round.index + 1} of {questions.length} ({item.language})</p>
          <div className="timer" style={{ "--p": `${(left / seconds) * 360}deg` }}><span>{clock}</span></div>
        </header>
        <h3>{item.question}</h3>
        {item.options ? (
          <div className="options">
            {Object.entries(item.options).map(([letter, text]) => (
              <button key={letter} disabled={caught} onClick={() => answer(letter)}
                className={value === letter ? "option selected" : "option"}>{letter}. {text}</button>
            ))}
          </div>
        ) : (
          <textarea className="editor" key={round.index} value={value} disabled={caught}
            rows={Math.min(22, item.code.split("\n").length + 2)} spellCheck="false"
            onChange={(e) => answer(e.target.value)} />
        )}
        <button onClick={submit} disabled={caught || !value}>Submit</button>
      </section>
    </>
  );
}
