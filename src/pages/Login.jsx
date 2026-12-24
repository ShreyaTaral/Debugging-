import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { teams } from "../data";

export default function Login() {
  const [id, setId] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const navigate = useNavigate();

  function handleSubmit(e) {
    e.preventDefault();
    const ok = teams.some((t) => t.id === id.trim() && t.password === password);
    if (!ok) return setError("Wrong team ID or password. Check them and try again.");
    sessionStorage.setItem("team", id.trim());
    navigate("/level1");
  }

  return (
    <section className="card">
      <h1 className="title" data-text="Techstrom">Techstrom</h1>
      <p>Something is broken on the other side. Debug your way back.</p>
      <form onSubmit={handleSubmit}>
        <label>Team ID<input value={id} onChange={(e) => setId(e.target.value)} required /></label>
        <label>Password<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required /></label>
        {error && <p className="error" role="alert">{error}</p>}
        <button>Enter the portal</button>
      </form>
    </section>
  );
}
