import { readFileSync, writeFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { db } from './db.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const DATA_DIR = join(__dirname, '..', 'data');
const QUESTIONS_PATH = join(DATA_DIR, 'questions.json');

let questionsByLevel = new Map();

// ext_id ('L2-PY-01') -> Supabase uuid, and reverse (uuid -> JSON question)
const uuidByExt = new Map();
const jsonByUuid = new Map();
const seqByExt = new Map();

export function loadQuestions() {
  const raw = readFileSync(QUESTIONS_PATH, 'utf-8');
  const all = JSON.parse(raw);
  const map = new Map();
  for (const q of all) {
    if (!map.has(q.level)) map.set(q.level, []);
    map.get(q.level).push(q);
  }
  questionsByLevel = map;

  // Stable sort sequence per question (used to order answers after hydration)
  for (const [, arr] of map) {
    arr.forEach((q, idx) => seqByExt.set(q.id, q.level * 1000 + idx));
  }
  console.log(`[hawkins] loaded ${all.length} questions across ${map.size} level(s)`);
}

/**
 * Upsert every questions.json row into Supabase (set_code='hawkins') so
 * submissions.question_id (FK) works and the AI grading Edge Function can
 * read prompt / starter code / reference solution / rubric.
 * Idempotent — safe on every boot.
 */
export async function ensureImported() {
  const all = getAllQuestionsFlat();

  const { data: existing, error: selErr } = await db
    .from('questions')
    .select('id, ext_id')
    .eq('set_code', 'hawkins')
    .limit(1000);
  if (selErr) throw selErr;

  const byExt = new Map((existing || []).map((r) => [r.ext_id, r.id]));
  const orderCounter = new Map();

  for (const q of all) {
    const orderIndex = orderCounter.get(q.level) ?? 0;
    orderCounter.set(q.level, orderIndex + 1);

    const row = {
      stage_id: q.level,
      order_index: orderIndex,
      title: String(q.prompt).split('\n')[0].slice(0, 160),
      prompt: q.prompt,
      language: String(q.language || 'python').toLowerCase(),
      code_snippet: q.code ?? q.buggyCode ?? null,
      options: q.type === 'mcq' ? q.options ?? null : null,
      bug_count: 1,
      difficulty: q.level === 1 ? 'easy' : q.level === 2 ? 'medium' : 'hard',
      marks: q.points ?? 10,
      time_limit_seconds: q.timeLimitSec ?? null,
      is_active: true,
      ext_id: q.id,
      qtype: q.type,
      error_line: q.errorLine ?? null,
      set_code: 'hawkins',
      updated_at: new Date().toISOString(),
    };

    let uuid = byExt.get(q.id);
    if (uuid) {
      const { error } = await db.from('questions').update(row).eq('id', uuid);
      if (error) throw new Error(`questions update (${q.id}): ${error.message}`);
    } else {
      const { data: inserted, error } = await db.from('questions').insert(row).select('id').single();
      if (error) throw new Error(`questions insert (${q.id}): ${error.message}`);
      uuid = inserted.id;
      byExt.set(q.id, uuid);
    }

    const secret = {
      question_id: uuid,
      correct_option_index: q.type === 'mcq' ? q.correctIndex ?? null : null,
      correct_solution: q.referenceFix ?? null,
      explanation:
        q.type === 'mcq'
          ? `Correct option index: ${q.correctIndex}.`
          : `Buggy line: ${q.errorLine ?? '?'}. Correct fix: ${q.referenceFix}`,
      updated_at: new Date().toISOString(),
    };
    const { error: secErr } = await db
      .from('question_secrets')
      .upsert(secret, { onConflict: 'question_id' });
    if (secErr) throw new Error(`question_secrets (${q.id}): ${secErr.message}`);

    uuidByExt.set(q.id, uuid);
    jsonByUuid.set(uuid, q);
  }

  console.log(`[hawkins] ${all.length} question(s) synced to Supabase (set_code='hawkins')`);
}

export function getUuidByExt(extId) {
  return uuidByExt.get(extId) || null;
}

export function getJsonByUuid(uuid) {
  return jsonByUuid.get(uuid) || null;
}

export function getSeqByExt(extId) {
  return seqByExt.get(extId) ?? 0;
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

export async function saveQuestions(all) {
  writeFileSync(QUESTIONS_PATH, `${JSON.stringify(all, null, 2)}\n`, 'utf-8');
  loadQuestions();
  await ensureImported();
}
