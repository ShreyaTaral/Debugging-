import level1 from "../questions/level1";
import level2 from "../questions/level2";
import level3 from "../questions/level3";
import { load } from "./Round";

export default function Result() {
  const team = sessionStorage.getItem("team");
  const score = level1.filter((q, i) => load(1)?.answers[i] === q.answer).length;

  function download() {
    let text = `Team: ${team}\nLevel 1 score: ${score}/${level1.length}\n`;
    [[2, level2], [3, level3]].forEach(([level, list]) =>
      list.forEach((q, i) => {
        text += `\n===== Level ${level}, Q${i + 1} (${q.language}) =====\n${load(level)?.answers[i] ?? "Not attempted"}\n`;
      }));
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
    link.download = `${team}-answers.txt`;
    link.click();
  }

  return (
    <section className="card">
      <h2>Mission complete</h2>
      <p>{team}, your Level 1 score is {score} out of {level1.length}.</p>
      <p>Download your Level 2 and 3 answers and give the file to the judges.</p>
      <button onClick={download}>Download answers</button>
    </section>
  );
}
