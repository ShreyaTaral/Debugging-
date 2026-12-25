import React, { useState, useEffect, useCallback } from 'react';
import { initializeApp } from 'firebase/app';
import { getDatabase, ref, set, onValue, update, remove } from 'firebase/database';
import { Trophy, Clock, Code, CheckCircle, XCircle, Play, Shield, Terminal, Users, Lock, RotateCcw } from 'lucide-react';

// ==========================================
// 1. PASTE YOUR FIREBASE CONFIG HERE
// ==========================================
const firebaseConfig = {
  apiKey: "AIzaSyCNbtv7TSSDtZ8bS9LT8w693WZouwGY9U0",
  authDomain: "demobug-75356.firebaseapp.com",
  databaseURL: "https://demobug-75356-default-rtdb.firebaseio.com",
  projectId: "demobug-75356",
  storageBucket: "demobug-75356.firebasestorage.app",
  messagingSenderId: "37340775895",
  appId: "1:37340775895:web:5a30951534009cc6ac3792",
  measurementId: "G-QQZN861P8K"
};

const ADMIN_PASSWORD = "admin123"; // Change your admin password here

const app = initializeApp(firebaseConfig);
const db = getDatabase(app);

// ==========================================
// 2. QUESTIONS DATA
// ==========================================
const LEVEL_1_QUESTIONS = [
  { lang: 'HTML', q: 'Which HTML tag is used to create a hyperlink?', options: ['<link>', '<a>', '<href>', '<url>'], answer: 1, solution: 'The <a> (anchor) tag defines a hyperlink using href.' },
  { lang: 'Python', q: 'What is the output of: print(type(5 / 2)) in Python 3?', options: ["<class 'int'>", "<class 'float'>", "<class 'double'>", 'Error'], answer: 1, solution: 'Single slash (/) division always returns a float in Python 3.' },
  { lang: 'Java', q: 'Which keyword prevents a variable from being modified in Java?', options: ['const', 'static', 'final', 'immutable'], answer: 2, solution: 'Java uses the "final" keyword to declare constants.' },
  { lang: 'HTML', q: 'Which attribute provides fallback text for an <img> tag?', options: ['title', 'src', 'alt', 'text'], answer: 2, solution: 'The "alt" attribute shows fallback text if the image fails to load.' },
  { lang: 'Python', q: 'What will len([1, [2, 3], 4]) return?', options: ['4', '3', '2', 'Error'], answer: 1, solution: 'There are 3 top-level elements: 1, [2, 3], and 4.' },
  { lang: 'Java', q: 'Default value of a boolean field in a Java class?', options: ['true', 'false', 'null', '0'], answer: 1, solution: 'Class-level boolean variables default to false.' },
  { lang: 'HTML', q: 'Which tag is used for the largest heading in HTML?', options: ['<head>', '<h6>', '<heading>', '<h1>'], answer: 3, solution: '<h1> is the largest heading tag.' },
  { lang: 'Python', q: 'Which of these is an immutable data type in Python?', options: ['List', 'Dictionary', 'Set', 'Tuple'], answer: 3, solution: 'Tuples cannot be modified after creation.' },
  { lang: 'Java', q: 'Which method is the entry point of a standalone Java program?', options: ['start()', 'run()', 'main()', 'init()'], answer: 2, solution: 'Execution starts at public static void main(String[] args).' },
  { lang: 'Python', q: 'What is the output of: print(2 ** 3)?', options: ['6', '8', '9', '5'], answer: 1, solution: '** is the exponentiation operator (2^3 = 8).' }
];

const LEVEL_2_QUESTIONS = [
  { lang: 'Python', title: 'Fix the Even Number Check', buggyCode: `def is_even(n):\n    if n % 2 = 0:\n        return True\n    return False`, expectedKeyword: '==', solution: `def is_even(n):\n    if n % 2 == 0:\n        return True\n    return False`, explanation: 'Use "==" for comparison instead of "=".' },
  { lang: 'Java', title: 'Fix the Missing Semicolon', buggyCode: `for (int i = 0; i < 5; i++) {\n    System.out.println(i)\n}`, expectedKeyword: 'println(i);', solution: `for (int i = 0; i < 5; i++) {\n    System.out.println(i);\n}`, explanation: 'Java statements must end with a semicolon (;).' },
  { lang: 'Python', title: 'Fix String Concatenation', buggyCode: `age = 20\nprint("Age is: " + age)`, expectedKeyword: 'str(age)', solution: `age = 20\nprint("Age is: " + str(age))`, explanation: 'Convert age to a string using str(age).' },
  { lang: 'Java', title: 'Fix String Comparison', buggyCode: `String a = new String("hi");\nif (a == "hi") {\n    System.out.println("Match");\n}`, expectedKeyword: '.equals(', solution: `String a = new String("hi");\nif (a.equals("hi")) {\n    System.out.println("Match");\n}`, explanation: 'Use .equals() to compare String values in Java.' },
  { lang: 'Python', title: 'Fix List Index Out of Range', buggyCode: `nums = [10, 20, 30]\nprint(nums[3])`, expectedKeyword: 'nums[2]', solution: `nums = [10, 20, 30]\nprint(nums[2])`, explanation: 'Python lists are 0-indexed, so the last element is index 2.' }
];

const LEVEL_3_QUESTIONS = [
  { lang: 'Java', title: 'Boss 1: Fix Array Sum & Out-of-Bounds Bug', buggyCode: `public class SumArray {\n    public static void main(String[] args) {\n        int[] arr = {5, 10, 15, 20};\n        int sum = 0;\n        for (int i = 0; i <= arr.length; i++) {\n            sum =+ arr[i];\n        }\n        System.out.println("Total: " + sum);\n    }\n}`, expectedKeyword: 'i < arr.length', solution: `public class SumArray {\n    public static void main(String[] args) {\n        int[] arr = {5, 10, 15, 20};\n        int sum = 0;\n        for (int i = 0; i < arr.length; i++) {\n            sum += arr[i];\n        }\n        System.out.println("Total: " + sum);\n    }\n}`, explanation: 'Use "i < arr.length" and "+=" instead of "=+".' },
  { lang: 'C', title: 'Boss 2: Fix Factorial Loop & Printf Specifier', buggyCode: `#include <stdio.h>\nint main() {\n    int n = 5, fact = 0;\n    for (int i = 1; i <= n; i++) {\n        fact = fact * i;\n    }\n    printf("Factorial: %s\\n", fact);\n    return 0;\n}`, expectedKeyword: 'fact = 1', solution: `#include <stdio.h>\nint main() {\n    int n = 5, fact = 1;\n    for (int i = 1; i <= n; i++) {\n        fact = fact * i;\n    }\n    printf("Factorial: %d\\n", fact);\n    return 0;\n}`, explanation: 'Initialize fact = 1 and use %d for integers in printf.' }
];

const getQuestions = (lvl) => (lvl === 1 ? LEVEL_1_QUESTIONS : lvl === 2 ? LEVEL_2_QUESTIONS : LEVEL_3_QUESTIONS);
const getTimeForLevel = (lvl) => (lvl === 1 ? 30 : lvl === 2 ? 180 : 600);

export default function App() {
  // Real-time synced state from Firebase
  const [gameState, setGameState] = useState({ pin: '4829', status: 'waiting', activeLevel: 1 });
  const [players, setPlayers] = useState([]);

  // Local User / Admin state
  const [role, setRole] = useState('player'); // player | admin_login | admin
  const [adminPass, setAdminPass] = useState('');
  const [pinInput, setPinInput] = useState('');
  const [username, setUsername] = useState('');
  const [joined, setJoined] = useState(false);
  const [joinError, setJoinError] = useState('');

  // Gameplay state
  const [completedLevel, setCompletedLevel] = useState(0);
  const [qIndex, setQIndex] = useState(0);
  const [timeLeft, setTimeLeft] = useState(30);
  const [score, setScore] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [totalAnswered, setTotalAnswered] = useState(0);
  const [selectedOption, setSelectedOption] = useState(null);
  const [codeInput, setCodeInput] = useState('');
  const [feedback, setFeedback] = useState(null);

  // Listen to Firebase Game State & Players in Real Time
  useEffect(() => {
    const stateRef = ref(db, 'game/state');
    const unsubState = onValue(stateRef, (snap) => {
      if (snap.exists()) {
        setGameState(snap.val());
      } else {
        set(stateRef, { pin: '4829', status: 'waiting', activeLevel: 1 });
      }
    });

    const playersRef = ref(db, 'game/players');
    const unsubPlayers = onValue(playersRef, (snap) => {
      if (snap.exists()) {
        const list = Object.values(snap.val()).sort((a, b) => b.score - a.score);
        setPlayers(list);
      } else {
        setPlayers([]);
      }
    });

    return () => { unsubState(); unsubPlayers(); };
  }, []);

  // When Admin starts a new level, auto-load Question 1 for players
  useEffect(() => {
    if (joined && gameState.status === 'playing' && gameState.activeLevel > completedLevel) {
      const qs = getQuestions(gameState.activeLevel);
      setQIndex(0);
      setTimeLeft(getTimeForLevel(gameState.activeLevel));
      setSelectedOption(null);
      setFeedback(null);
      if (gameState.activeLevel > 1) setCodeInput(qs[0].buggyCode);
    }
  }, [gameState.status, gameState.activeLevel, joined, completedLevel]);

  const activeQuestions = getQuestions(gameState.activeLevel);
  const currentQ = activeQuestions[qIndex];
  const isPlayingNow = joined && gameState.status === 'playing' && gameState.activeLevel > completedLevel && !feedback;

  // Submit Answer & Update Firebase
  const handleSubmit = useCallback((isTimeout = false) => {
    if (!currentQ) return;
    let isCorrect = false;
    let earned = 0;

    if (gameState.activeLevel === 1) {
      isCorrect = !isTimeout && selectedOption === currentQ.answer;
      if (isCorrect) earned = 100 + timeLeft * 2;
    } else {
      isCorrect = !isTimeout && codeInput.includes(currentQ.expectedKeyword);
      if (isCorrect) earned = (gameState.activeLevel === 2 ? 250 : 500) + timeLeft;
    }

    const newScore = score + earned;
    const newCorrect = correctCount + (isCorrect ? 1 : 0);
    const newTotal = totalAnswered + 1;
    const accuracy = Math.round((newCorrect / newTotal) * 100);

    setScore(newScore);
    setCorrectCount(newCorrect);
    setTotalAnswered(newTotal);
    setFeedback({ isCorrect, isTimeout, earned, solution: currentQ.solution, explanation: currentQ.explanation || '' });

    // Sync updated score to Realtime Database
    const safeKey = username.replace(/[.#$/[\]]/g, '_');
    update(ref(db, `game/players/${safeKey}`), {
      score: newScore,
      accuracy,
      lastLevel: gameState.activeLevel
    });
  }, [currentQ, gameState.activeLevel, selectedOption, codeInput, timeLeft, score, correctCount, totalAnswered, username]);

  // Countdown Timer & Auto-Submit
  useEffect(() => {
    if (!isPlayingNow) return;
    if (timeLeft <= 0) {
      handleSubmit(true);
      return;
    }
    const timer = setInterval(() => setTimeLeft((t) => t - 1), 1000);
    return () => clearInterval(timer);
  }, [isPlayingNow, timeLeft, handleSubmit]);

  // Player Join Lobby (Kahoot-style)
  const handleJoin = (e) => {
    e.preventDefault();
    if (pinInput.trim() !== String(gameState.pin)) {
      setJoinError('Invalid Game PIN! Ask the Admin for the correct PIN.');
      return;
    }
    if (!username.trim()) return;
    const safeKey = username.trim().replace(/[.#$/[\]]/g, '_');
    set(ref(db, `game/players/${safeKey}`), {
      username: username.trim(),
      score: 0,
      accuracy: 0,
      lastLevel: 0
    });
    setJoinError('');
    setJoined(true);
  };

  // Next Question inside current level
  const nextQuestion = () => {
    setFeedback(null);
    if (qIndex + 1 < activeQuestions.length) {
      const nextIdx = qIndex + 1;
      setQIndex(nextIdx);
      setTimeLeft(getTimeForLevel(gameState.activeLevel));
      setSelectedOption(null);
      if (gameState.activeLevel > 1) setCodeInput(activeQuestions[nextIdx].buggyCode);
    } else {
      // Finished this level -> wait for Admin to start next level
      setCompletedLevel(gameState.activeLevel);
    }
  };

  // Admin Actions
  const updateGameState = (patch) => update(ref(db, 'game/state'), patch);
  const resetAllPlayers = () => {
    remove(ref(db, 'game/players'));
    updateGameState({ status: 'waiting', activeLevel: 1 });
  };
  const generateNewPin = () => updateGameState({ pin: String(Math.floor(1000 + Math.random() * 9000)) });

  const formatTime = (sec) => `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 font-sans p-4 md:p-8">
      {/* Header */}
      <header className="max-w-5xl mx-auto flex justify-between items-center border-b border-cyan-500/30 pb-4 mb-8">
        <div className="flex items-center gap-3">
          <Terminal className="w-8 h-8 text-cyan-400" />
          <h1 className="text-2xl font-bold tracking-wider text-cyan-400">CYBERDEBUG ARENA</h1>
        </div>
        <div className="flex items-center gap-4">
          {joined && role === 'player' && (
            <span className="bg-cyan-500/20 border border-cyan-400/40 px-3 py-1 rounded-full text-cyan-300 text-sm font-bold">
              {username} • {score} XP
            </span>
          )}
          <button
            onClick={() => setRole(role === 'player' ? 'admin_login' : 'player')}
            className="text-xs bg-slate-800 hover:bg-slate-700 px-3 py-2 rounded-lg flex items-center gap-1 text-slate-300"
          >
            <Shield className="w-4 h-4 text-purple-400" /> {role === 'player' ? 'Admin' : 'Player View'}
          </button>
        </div>
      </header>

      {/* ================= ADMIN LOGIN ================= */}
      {role === 'admin_login' && (
        <div className="max-w-md mx-auto bg-slate-900 border border-purple-500/40 rounded-2xl p-8">
          <h2 className="text-xl font-bold mb-4 flex items-center gap-2"><Lock className="w-5 h-5 text-purple-400" /> Admin Host Login</h2>
          <input
            type="password"
            placeholder="Enter Admin Password"
            value={adminPass}
            onChange={(e) => setAdminPass(e.target.value)}
            className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-3 mb-4 outline-none"
          />
          <button
            onClick={() => adminPass === ADMIN_PASSWORD ? setRole('admin') : alert('Wrong password!')}
            className="w-full bg-purple-600 hover:bg-purple-500 font-bold py-3 rounded-xl"
          >
            ENTER HOST PANEL
          </button>
        </div>
      )}

      {/* ================= ADMIN CONTROL PANEL ================= */}
      {role === 'admin' && (
        <div className="max-w-5xl mx-auto grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 bg-slate-900 border border-purple-500/40 rounded-2xl p-6 space-y-6">
            <div className="flex justify-between items-center bg-slate-950 p-4 rounded-xl border border-slate-800">
              <div>
                <p className="text-xs text-slate-400 uppercase">Kahoot-Style Game PIN</p>
                <p className="text-4xl font-mono font-bold text-cyan-400 tracking-widest">{gameState.pin}</p>
              </div>
              <button onClick={generateNewPin} className="bg-slate-800 hover:bg-slate-700 px-4 py-2 rounded-lg text-sm">
                New PIN
              </button>
            </div>

            <div>
              <p className="text-sm text-slate-400 mb-3">
                Current Status: <strong className="text-white uppercase">{gameState.status}</strong> (Level {gameState.activeLevel})
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <button onClick={() => updateGameState({ status: 'playing', activeLevel: 1 })} className="bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold py-3 rounded-xl">
                  ▶ Start Level 1 (MCQ)
                </button>
                <button onClick={() => updateGameState({ status: 'playing', activeLevel: 2 })} className="bg-purple-500 hover:bg-purple-400 text-white font-bold py-3 rounded-xl">
                  ▶ Start Level 2 (Short)
                </button>
                <button onClick={() => updateGameState({ status: 'playing', activeLevel: 3 })} className="bg-pink-600 hover:bg-pink-500 text-white font-bold py-3 rounded-xl">
                  ▶ Start Level 3 (Boss)
                </button>
              </div>
            </div>

            <div className="flex flex-wrap gap-3 pt-4 border-t border-slate-800">
              <button onClick={() => updateGameState({ status: 'waiting' })} className="bg-slate-800 hover:bg-slate-700 px-4 py-2 rounded-xl text-sm">
                ⏸ Hold in Lobby
              </button>
              <button onClick={() => updateGameState({ status: 'finished' })} className="bg-yellow-500 hover:bg-yellow-400 text-slate-950 font-bold px-4 py-2 rounded-xl text-sm">
                🏆 End Event & Show Podium
              </button>
              <button onClick={resetAllPlayers} className="bg-red-500/20 hover:bg-red-500/30 text-red-400 px-4 py-2 rounded-xl text-sm flex items-center gap-1 ml-auto">
                <RotateCcw className="w-4 h-4" /> Reset All Players
              </button>
            </div>
          </div>

          {/* Live Player List & Leaderboard */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6">
            <h3 className="font-bold flex items-center gap-2 mb-4 text-yellow-400">
              <Users className="w-5 h-5" /> Joined Players ({players.length})
            </h3>
            <div className="space-y-2 max-h-96 overflow-y-auto">
              {players.map((p, i) => (
                <div key={i} className="flex justify-between items-center bg-slate-950 p-3 rounded-xl border border-slate-800 text-sm">
                  <span><strong className="text-cyan-400">#{i + 1}</strong> {p.username}</span>
                  <span className="font-mono font-bold text-yellow-400">{p.score} XP</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ================= PLAYER VIEW ================= */}
      {role === 'player' && (
        <main className="max-w-5xl mx-auto grid grid-cols-1 lg:grid-cols-3 gap-8">
          <div className="lg:col-span-2">
            {/* 1. Kahoot-Style PIN + Username Entry */}
            {!joined && (
              <div className="bg-slate-900 border border-cyan-500/30 rounded-2xl p-8">
                <h2 className="text-3xl font-bold mb-2">Join the Debugging Event</h2>
                <p className="text-slate-400 mb-6">Enter the Game PIN shown on the host screen and your username.</p>
                <form onSubmit={handleJoin} className="space-y-4">
                  <input
                    type="text"
                    placeholder="Game PIN (e.g. 4829)"
                    value={pinInput}
                    onChange={(e) => setPinInput(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 focus:border-cyan-400 rounded-xl px-4 py-3 text-center text-2xl font-mono tracking-widest outline-none"
                    required
                  />
                  <input
                    type="text"
                    placeholder="Your Username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 focus:border-cyan-400 rounded-xl px-4 py-3 outline-none"
                    required
                  />
                  {joinError && <p className="text-red-400 text-sm">{joinError}</p>}
                  <button type="submit" className="w-full bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold py-3 rounded-xl flex items-center justify-center gap-2">
                    <Play className="w-5 h-5" /> JOIN LOBBY
                  </button>
                </form>
              </div>
            )}

            {/* 2. Waiting Lobby */}
            {joined && (gameState.status === 'waiting' || (gameState.status === 'playing' && gameState.activeLevel <= completedLevel)) && (
              <div className="bg-slate-900 border border-cyan-500/30 rounded-2xl p-10 text-center">
                <div className="w-16 h-16 border-4 border-cyan-400 border-t-transparent rounded-full animate-spin mx-auto mb-6"></div>
                <h2 className="text-2xl font-bold mb-2">You're in, {username}!</h2>
                <p className="text-slate-400">
                  {completedLevel > 0
                    ? `Level ${completedLevel} complete! Waiting for Admin to start the next level...`
                    : 'Waiting for the Admin to start Level 1...'}
                </p>
                <p className="mt-4 text-sm text-cyan-400">{players.length} participant(s) in lobby</p>
              </div>
            )}

            {/* 3. Active Question */}
            {isPlayingNow && currentQ && (
              <div className="bg-slate-900 border border-cyan-500/30 rounded-2xl p-6">
                <div className="flex justify-between items-center mb-4">
                  <span className="text-xs font-bold uppercase bg-purple-500/20 text-purple-300 px-3 py-1 rounded-full">
                    Level {gameState.activeLevel} • {currentQ.lang} • Q{qIndex + 1}/{activeQuestions.length}
                  </span>
                  <div className={`flex items-center gap-2 font-mono text-lg font-bold ${timeLeft <= 10 ? 'text-red-400 animate-pulse' : 'text-cyan-400'}`}>
                    <Clock className="w-5 h-5" /> {formatTime(timeLeft)}
                  </div>
                </div>

                {gameState.activeLevel === 1 ? (
                  <div>
                    <h3 className="text-xl font-semibold mb-6">{currentQ.q}</h3>
                    <div className="space-y-3 mb-6">
                      {currentQ.options.map((opt, idx) => (
                        <button
                          key={idx}
                          onClick={() => setSelectedOption(idx)}
                          className={`w-full text-left p-4 rounded-xl border transition ${
                            selectedOption === idx ? 'bg-cyan-500/20 border-cyan-400' : 'bg-slate-950 border-slate-800 hover:border-slate-600'
                          }`}
                        >
                          {opt}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div>
                    <h3 className="text-xl font-semibold mb-2 flex items-center gap-2"><Code className="w-5 h-5 text-cyan-400" /> {currentQ.title}</h3>
                    <textarea
                      value={codeInput}
                      onChange={(e) => setCodeInput(e.target.value)}
                      rows={10}
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl p-4 font-mono text-sm text-green-400 outline-none mb-6"
                    />
                  </div>
                )}

                <button onClick={() => handleSubmit(false)} className="w-full bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold py-3 rounded-xl">
                  SUBMIT ANSWER
                </button>
              </div>
            )}

            {/* 4. Solution Feedback */}
            {joined && feedback && (
              <div className="bg-slate-900 border border-cyan-500/30 rounded-2xl p-6">
                <div className="flex items-center gap-3 mb-4">
                  {feedback.isCorrect ? <CheckCircle className="w-8 h-8 text-green-400" /> : <XCircle className="w-8 h-8 text-red-400" />}
                  <div>
                    <h3 className="text-xl font-bold">{feedback.isTimeout ? "Time's Up! Auto-Submitted" : feedback.isCorrect ? 'Bug Squashed!' : 'Incorrect Fix'}</h3>
                    <p className="text-sm text-cyan-400">Earned +{feedback.earned} XP</p>
                  </div>
                </div>
                <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 mb-6">
                  <p className="text-xs uppercase text-slate-400 font-bold mb-2">Official Solution:</p>
                  <pre className="font-mono text-sm text-green-400 whitespace-pre-wrap">{feedback.solution}</pre>
                  {feedback.explanation && <p className="text-sm text-slate-300 mt-3 border-t border-slate-800 pt-2">{feedback.explanation}</p>}
                </div>
                <button onClick={nextQuestion} className="w-full bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold py-3 rounded-xl">
                  NEXT →
                </button>
              </div>
            )}

            {/* 5. Event Finished */}
            {joined && gameState.status === 'finished' && (
              <div className="bg-slate-900 border border-yellow-500/40 rounded-2xl p-8 text-center">
                <Trophy className="w-16 h-16 text-yellow-400 mx-auto mb-4" />
                <h2 className="text-3xl font-bold mb-2">Event Finished!</h2>
                <p className="text-slate-400">Final Score: <strong className="text-cyan-400">{score} XP</strong></p>
              </div>
            )}
          </div>

          {/* Live Leaderboard */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 h-fit">
            <h3 className="text-lg font-bold flex items-center gap-2 mb-4 text-yellow-400">
              <Trophy className="w-5 h-5" /> LIVE LEADERBOARD
            </h3>
            <div className="space-y-3">
              {players.slice(0, 10).map((p, idx) => (
                <div key={idx} className="flex justify-between items-center bg-slate-950 p-3 rounded-xl border border-slate-800">
                  <div className="flex items-center gap-3">
                    <span className="font-bold text-cyan-400">#{idx + 1}</span>
                    <div>
                      <p className="font-semibold text-sm">{p.username}</p>
                      <p className="text-xs text-slate-500">Accuracy: {p.accuracy || 0}%</p>
                    </div>
                  </div>
                  <span className="font-mono font-bold text-yellow-400">{p.score} XP</span>
                </div>
              ))}
            </div>
          </div>
        </main>
      )}
    </div>
  );
}