import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const DATA_DIR = join(__dirname, '..', 'data');
const QUESTIONS_PATH = join(DATA_DIR, 'questions.json');

let questionsByLevel = new Map();

export function loadQuestions() {
  const raw = readFileSync(QUESTIONS_PATH, 'utf-8');
  const all = JSON.parse(raw);
  const map = new Map();
  for (const q of all) {
    if (!map.has(q.level)) map.set(q.level, []);
    map.get(q.level).push(q);
  }
  questionsByLevel = map;
  console.log(`[hawkins] loaded ${all.length} questions across ${map.size} level(s)`);
}

export function getLevelQuestions(level) {
  return questionsByLevel.get(level) || [];
}

/** Strip server-only fields before sending to client. correctIndex never leaves. */
export function toPublicQuestion(q) {
  const { correctIndex, referenceFix, ...pub } = q;
  return pub;
}

export function findQuestionById(id) {
  for (const arr of questionsByLevel.values()) {
    const q = arr.find(x => x.id === id);
    if (q) return q;
  }
  return null;
}

export function getAllQuestionsFlat() {
  const all = [];
  for (const arr of questionsByLevel.values()) all.push(...arr);
  return all;
}