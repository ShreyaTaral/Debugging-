// ============================================================================
// AI grading — Google Gemini, called directly by the gateway (no edge-function
// deployment needed; GEMINI_API_KEY lives in server/.env).
//
// GRADING POLICY (enforced in the system prompt — identical to the original
// ai-grade-submissions Edge Function):
//   - STRICTLY ignore formatting, spacing, blank lines, tabs vs spaces, brace
//     style, variable naming and comment style.
//   - Judge ONLY on:
//       1. Correctness of logic
//       2. Fewer remaining errors / bugs fixed
//       3. Time & space efficiency
//       4. Edge-case & runtime safety
//
// Results are persisted to submissions (marks + reviewer_comment) and to the
// migration-007 columns (ai_efficiency / ai_remaining_errors / ai_confidence)
// so the leaderboard can rank by AI-judged efficiency.
// ============================================================================
import { db } from './db.js';
import { getUuidByExt } from './questions.js';
import { getPendingReviewQueue } from './scoring.js';

const API_KEY = process.env.GEMINI_API_KEY || '';
// gemini-2.5-flash is no longer callable for new API keys (404 from Google);
// the API explicitly recommends gemini-3.5-flash-lite. Override via GEMINI_MODEL.
const MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
const PLACEHOLDER = 'PASTE_GEMINI_API_KEY_HERE';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function isAiGradingConfigured() {
  return !!API_KEY && API_KEY !== PLACEHOLDER;
}

const SYSTEM_INSTRUCTION = `You are an expert C and Python debugging competition judge.
Evaluate a participant's submitted code against the problem prompt, original buggy starter code, reference solution, and grading rubric.

STRICT RULES — WHAT TO IGNORE:
- Completely IGNORE cosmetic spacing, extra blank lines, tabs vs spaces, trailing whitespace, brace placement ({ on same vs next line), line wrapping, variable naming style, and comment style.
- Never deduct marks for formatting or whitespace differences. (For Python, only flag indentation if it actually changes program logic or causes an IndentationError that prevents execution.)

STRICT CRITERIA — WHAT TO JUDGE (in order of importance):
1. Correctness of logic: Does the program solve the stated problem accurately?
2. Fewer errors / bugs fixed: How many of the original bugs were properly fixed, and how many syntax, logic, runtime, or memory errors remain?
3. Efficiency: Time and space complexity (avoid unnecessary nested loops, redundant work, or wasteful allocations compared to an optimal solution).
4. Edge-case & safety: Bounds checks, NULL checks, integer overflow, memory leaks/use-after-free in C, off-by-one guards, and expected return values.

Award fair partial credit proportionally to bugs fixed and logic correctness.
Return strictly valid JSON matching the requested schema.`;

function clampScore(value, maxMarks) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  const clamped = Math.max(0, Math.min(maxMarks, num));
  return Math.round(clamped * 2) / 2; // round to nearest 0.5
}

function formatReviewerComment(result) {
  const fixedPart = result.bugs_fixed.length > 0 ? `Fixed: ${result.bugs_fixed.join('; ')}.` : '';
  const missedPart = result.bugs_missed.length > 0 ? `Remaining: ${result.bugs_missed.join('; ')}.` : '';
  const parts = [
    `[AI Gemini | Logic: ${result.logic_correctness} | Errors remaining: ${result.remaining_errors} | Efficiency: ${result.efficiency}${result.elapsed_seconds == null ? '' : ` | Time: ${result.elapsed_seconds}s`} | Tab changes: ${result.tab_changed ? 'yes' : 'no'} (${result.tab_switch_count}) | Confidence: ${result.confidence}]`,
    result.feedback.trim(),
    fixedPart,
    missedPart,
  ].filter(Boolean);
  return parts.join(' ');
}

// Whitespace-insensitive compare — blank/unchanged answers score 0 without
// spending a Gemini call (same rule as the Edge Function).
function normalizeForBlankCheck(code) {
  return (code ?? '').replace(/\s+/g, '');
}

// Never leak the API key if Google echoes the request URL back in an error.
function safeErrMessage(msg) {
  return String(msg || 'unknown error').replace(/key=[^&\s"']+/gi, 'key=***').slice(0, 300);
}

async function callGeminiGrade(params) {
  // Google occasionally returns transient 429/5xx (demand spikes). Retry with
  // backoff before surfacing an error to the admin.
  let lastErr;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      return await requestGemini(params);
    } catch (err) {
      lastErr = err;
      const transient = /API error \((429|500|502|503|504)\)/.test(String(err.message));
      if (!transient || attempt === 3) throw err;
      await sleep(attempt * 1500);
    }
  }
  throw lastErr;
}

async function requestGemini({ language, title, prompt, starterCode, referenceSolution, rubric, submittedCode, maxMarks, elapsedSeconds, tabSwitchCount }) {
  const userPrompt = [
    `Challenge: ${title}`,
    `Language: ${language}`,
    `Max Marks: ${maxMarks}`,
    ...(elapsedSeconds == null ? [] : [`Time taken for this question: ${elapsedSeconds} seconds`]),
    `Participant tab/window switches recorded: ${tabSwitchCount} (${tabSwitchCount > 0 ? 'yes' : 'no'})`,
    `Prompt:\n${prompt}`,
    `Original Buggy Starter Code:\n\`\`\`${language}\n${starterCode}\n\`\`\``,
    `Reference Solution (Admin Only):\n\`\`\`${language}\n${referenceSolution}\n\`\`\``,
    `Grading Rubric:\n${rubric || 'Award marks proportionally for each bug fixed, correct logic, fewer remaining errors, and efficiency.'}`,
    `Participant Submitted Code:\n\`\`\`${language}\n${submittedCode}\n\`\`\``,
    `Judge logic correctness, bugs fixed and remaining, and time/space efficiency. Use time taken and recorded tab/window switches as context when assessing the submission. Do not deduct marks solely because a participant switched tabs. Ignore cosmetic spacing, tabs versus spaces, blank lines, and formatting style. Return score between 0 and ${maxMarks}.`,
  ].join('\n\n');

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    MODEL
  )}:generateContent?key=${encodeURIComponent(API_KEY)}`;

  const resp = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: SYSTEM_INSTRUCTION }] },
      contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
      generationConfig: {
        temperature: 0.1,
        responseMimeType: 'application/json',
        responseSchema: {
          type: 'OBJECT',
          properties: {
            score: { type: 'NUMBER' },
            logic_correctness: { type: 'STRING', enum: ['correct', 'partially_correct', 'incorrect'] },
            remaining_errors: { type: 'INTEGER' },
            efficiency: { type: 'STRING', enum: ['optimal', 'acceptable', 'inefficient'] },
            bugs_fixed: { type: 'ARRAY', items: { type: 'STRING' } },
            bugs_missed: { type: 'ARRAY', items: { type: 'STRING' } },
            confidence: { type: 'STRING', enum: ['high', 'medium', 'low'] },
            feedback: { type: 'STRING' },
          },
          required: [
            'score',
            'logic_correctness',
            'remaining_errors',
            'efficiency',
            'bugs_fixed',
            'bugs_missed',
            'confidence',
            'feedback',
          ],
        },
      },
    }),
  });

  if (!resp.ok) {
    const errText = await resp.text();
    throw new Error(`Gemini API error (${resp.status}): ${safeErrMessage(errText)}`);
  }

  const payload = await resp.json();
  const rawText = payload?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!rawText) throw new Error('Gemini returned an empty response.');

  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('Gemini returned malformed JSON.');
  }

  return {
    score: clampScore(parsed.score, maxMarks),
    logic_correctness: ['correct', 'partially_correct', 'incorrect'].includes(parsed.logic_correctness) ? parsed.logic_correctness : 'partially_correct',
    remaining_errors: Math.max(0, Math.round(Number(parsed.remaining_errors) || 0)),
    efficiency:
      parsed.efficiency === 'optimal' || parsed.efficiency === 'acceptable' || parsed.efficiency === 'inefficient'
        ? parsed.efficiency
        : 'acceptable',
    bugs_fixed: Array.isArray(parsed.bugs_fixed) ? parsed.bugs_fixed.map(String) : [],
    bugs_missed: Array.isArray(parsed.bugs_missed) ? parsed.bugs_missed.map(String) : [],
    confidence:
      parsed.confidence === 'high' || parsed.confidence === 'medium' || parsed.confidence === 'low'
        ? parsed.confidence
        : 'medium',
    feedback: typeof parsed.feedback === 'string' ? parsed.feedback : 'Evaluated by Gemini AI.',
  };
}

/**
 * Grade ONE pending review item (from getPendingReviewQueue) and persist it.
 * Returns a compact result; throws on Gemini/DB failure.
 */
export async function gradeAnswer({ item, adminUserId = null, adminEmail = null }) {
  const maxMarks = item.pointsPossible || 0;
  const submittedNorm = normalizeForBlankCheck(item.studentAnswer);
  const starterNorm = normalizeForBlankCheck(item.buggyCode);

  let grade;
  if (!submittedNorm || submittedNorm === starterNorm) {
    grade = {
      score: 0,
      remaining_errors: 1,
      efficiency: 'inefficient',
      bugs_fixed: [],
      bugs_missed: ['Code is blank or unchanged from buggy starter code.'],
      confidence: 'high',
      logic_correctness: 'incorrect',
      feedback: 'No effective changes detected compared to starter code.',
    };
  } else {
    grade = await callGeminiGrade({
      language: String(item.language || 'python').toLowerCase(),
      title: String(item.prompt || item.questionId).split('\n')[0].slice(0, 160),
      prompt: item.prompt || '',
      starterCode: item.buggyCode || '',
      referenceSolution: item.referenceFix || '',
      rubric: `Buggy line: ${item.errorLine ?? '?'}. Correct fix: ${item.referenceFix || 'n/a'}`,
      submittedCode: String(item.studentAnswer ?? ''),
      maxMarks,
      elapsedSeconds: item.elapsedSeconds,
      tabSwitchCount: Number(item.tabSwitchCount || 0),
    });
  }

  grade.elapsed_seconds = item.elapsedSeconds ?? null;
  grade.tab_switch_count = Number(item.tabSwitchCount || 0);
  grade.tab_changed = grade.tab_switch_count > 0;
  const comment = formatReviewerComment(grade);
  const uuid = getUuidByExt(item.questionId);
  if (!uuid) throw new Error(`Unknown question ${item.questionId}`);

  const { error } = await db
    .from('submissions')
    .update({
      marks_awarded: grade.score,
      reviewer_comment: comment,
      reviewed_by: adminUserId,
      reviewed_at: new Date().toISOString(),
      ai_efficiency: grade.efficiency,
      ai_remaining_errors: grade.remaining_errors,
      ai_confidence: grade.confidence,
      review_claimed_by: null,
      review_claimed_at: null,
      updated_at: new Date().toISOString(),
    })
    .eq('participant_id', item.participantId)
    .eq('question_id', uuid);
  if (error) throw new Error(`submissions update failed: ${error.message}`);

  // Audit trail (best effort — never fails the grade)
  try {
    await db.from('admin_actions').insert({
      admin_user_id: adminUserId,
      admin_email: adminEmail,
      action: 'ai_grade_submission',
      target_type: 'submission',
      target_id: `${item.participantId}:${uuid}`,
      metadata: {
        model: MODEL,
        question_id: item.questionId,
        marks_awarded: grade.score,
        max_marks: maxMarks,
        remaining_errors: grade.remaining_errors,
        efficiency: grade.efficiency,
        confidence: grade.confidence,
      },
    });
  } catch {
    /* ignore */
  }

  return {
    participantId: item.participantId,
    questionId: item.questionId,
    earned: grade.score,
    max: maxMarks,
    efficiency: grade.efficiency,
    remainingErrors: grade.remaining_errors,
    confidence: grade.confidence,
    comment,
  };
}

/** Grade every pending (real-participant) review item, paced for free-tier quotas. */
export async function gradeAllPending({ adminUserId = null, adminEmail = null } = {}) {
  const { items } = await getPendingReviewQueue({ reveal: true });
  const results = [];
  let graded = 0;
  let failed = 0;

  for (let i = 0; i < items.length; i += 1) {
    const item = items[i];
    try {
      const r = await gradeAnswer({ item, adminUserId, adminEmail });
      results.push({ ok: true, ...r });
      graded += 1;
    } catch (err) {
      results.push({
        ok: false,
        participantId: item.participantId,
        questionId: item.questionId,
        error: safeErrMessage(err?.message),
      });
      failed += 1;
    }
    if (i < items.length - 1) await sleep(350); // gentle pacing for Gemini RPM quotas
  }

  return { ok: true, model: MODEL, graded, failed, results };
}
