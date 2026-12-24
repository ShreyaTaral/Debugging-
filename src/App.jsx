import { Routes, Route, Navigate, useLocation } from "react-router-dom";
import Atmosphere from "./Atmosphere";
import Login from "./pages/Login";
import Round from "./pages/Round";
import Result from "./pages/Result";
import level1 from "./questions/level1";
import level2 from "./questions/level2";
import level3 from "./questions/level3";

function Protected({ children }) {
  return sessionStorage.getItem("team") ? children : <Navigate to="/" replace />;
}

export default function App() {
  const location = useLocation();
  return (
    <>
      <Atmosphere />
      <main key={location.pathname} className="page">
        <Routes location={location}>
          <Route path="/" element={<Login />} />
          {/* seconds = time for EACH question */}
          <Route path="/level1" element={<Protected><Round level={1} questions={level1} seconds={30} next="/level2" /></Protected>} />
          <Route path="/level2" element={<Protected><Round level={2} questions={level2} seconds={180} next="/level3" /></Protected>} />
          <Route path="/level3" element={<Protected><Round level={3} questions={level3} seconds={600} next="/result" /></Protected>} />
          <Route path="/result" element={<Protected><Result /></Protected>} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </>
  );
}
