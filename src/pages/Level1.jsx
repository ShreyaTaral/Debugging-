import { useEffect, useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { questions, SECONDS } from "../data";
import Monster from "../Monster";

const newDeadline = () => Date.now() + SECONDS * 1000;

export default function Level1() {
  const team = sessionStorage.getItem("team");
  // Saved progress stops a page refresh from restarting the timer
  const [quiz, setQuiz] = useState(() =>
    JSON.parse(sessionStorage.getItem(`quiz:${team}`)) || { current: 0, score: 0, deadline: newDeadline() });
  const [selected, setSelected] = useState(null);
  const [left, setLeft] = useState(SECONDS);
  const [caught, setCaught] = useState(false);
  const navigate = useNavigate();
  const done = sessionStorage.getItem(`score:${team}`) !== null;
  const item = questions[quiz.current];
  const last = quiz.current === questions.length - 1;

  function submit() {
    const score = quiz.score + (selected === item.answer ? 1 : 0);
    if (last) {
      sessionStorage.setItem(`score:${team}`, score);
      return navigate("/result", { replace: true });
    }
    setSelected(null);
    setLeft(SECONDS);
    setQuiz({ current: quiz.current + 1, score, deadline: newDeadline() });
  }

  useEffect(() => {
    if (done) return;
    sessionStorage.setItem(`quiz:${team}`, JSON.stringify(quiz));
    const timer = setInterval(() => {
      const seconds = Math.max(0, Math.ceil((quiz.deadline - Date.now()) / 1000));
      setLeft(seconds);
      if (seconds === 0) {
        clearInterval(timer);
        setCaught(true);
      }
    }, 200);
    return () => clearInterval(timer);
  }, [quiz, selected]);

  // Show the monster, then auto-submit whatever is selected
  useEffect(() => {
    if (!caught) return;
    const timeout = setTimeout(() => {
      setCaught(false);
      submit();
    }, 2500);
    return () => clearTimeout(timeout);
  }, [caught]);

  if (done) return <Navigate to="/result" replace />;
  const danger = left <= 10;

  return (
    <>
    {caught && <Monster />}
    <section className={danger ? "card danger" : "card"}>
      <header className="top">
        <div>
          <h2>The Upside Down</h2>
          <p>Level 1, {item.lang}</p>
        </div>
        <div className="timer" style={{ "--p": `${(left / SECONDS) * 360}deg` }} aria-label={`${left} seconds left`}>
          <span>{left}</span>
        </div>
      </header>
      <div className="progress" aria-label={`Question ${quiz.current + 1} of ${questions.length}`}>
        {questions.map((_, i) => <i key={i} className={i <= quiz.current ? "on" : ""} />)}
      </div>
      <div className="question" key={quiz.current}>
        <h3>{item.q}</h3>
        {item.code && <pre>{item.code}</pre>}
        <div className="options">
          {item.options.map((option, i) => (
            <button key={option} className={selected === i ? "option selected" : "option"}
              aria-pressed={selected === i} disabled={caught} onClick={() => setSelected(i)}>
              {option}
            </button>
          ))}
        </div>
      </div>
      <p className="warning">{danger ? "Something is coming. Answer now!" : "The gate is quiet. For now."}</p>
      <button onClick={submit} disabled={selected === null || caught}>Lock answer</button>
    </section>
    </>
  );
}
