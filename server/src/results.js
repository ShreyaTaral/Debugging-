import { readFileSync, writeFileSync, renameSync, existsSync, unlinkSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const DATA_DIR = join(__dirname, '..', 'data');
const RESULTS_PATH = join(DATA_DIR, 'results.json');
const RESULTS_TMP = join(DATA_DIR, 'results.json.tmp');

let cached = null; // null = not published, or { published:true, publishedAt, ...standings }

export function loadResults() {
  if (!existsSync(RESULTS_PATH)) {
    cached = null;
    return;
  }
  try {
    cached = JSON.parse(readFileSync(RESULTS_PATH, 'utf-8'));
    console.log(`[hawkins] results loaded — published: ${!!cached?.published}`);
  } catch (err) {
    console.error('[hawkins] failed to load results.json:', err.message);
    cached = null;
  }
}

export function getResults() {
  return cached;
}

export function saveResults(obj) {
  cached = obj;
  try {
    const json = JSON.stringify(obj, null, 2);
    writeFileSync(RESULTS_TMP, json, 'utf-8');
    renameSync(RESULTS_TMP, RESULTS_PATH);
  } catch (err) {
    console.error('[hawkins] failed to save results.json:', err.message);
  }
}

export function clearResults() {
  cached = null;
  try { if (existsSync(RESULTS_PATH)) unlinkSync(RESULTS_PATH); } catch { /* ignore */ }
}