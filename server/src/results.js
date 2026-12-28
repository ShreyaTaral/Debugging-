// Published leaderboard results — backed by the hawkins_results table
// (replaces server/data/results.json). Cached in memory, write-through.
import { db } from './db.js';

let cached = null; // null = not published, or { published:true, publishedAt, ...standings }

export async function loadResults() {
  const { data, error } = await db.from('hawkins_results').select('*').eq('id', true).maybeSingle();
  if (error) throw error;
  const payload = data?.payload;
  cached = payload && payload.published ? payload : null;
  console.log(`[hawkins] results loaded — published: ${!!cached?.published}`);
}

export function getResults() {
  return cached;
}

export async function saveResults(obj) {
  cached = obj;
  const { error } = await db.from('hawkins_results').upsert(
    {
      id: true,
      payload: obj ?? {},
      published_at: obj?.publishedAt ? new Date(obj.publishedAt).toISOString() : null,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'id' }
  );
  if (error) throw error;
}

export async function clearResults() {
  cached = null;
  const { error } = await db.from('hawkins_results').upsert(
    { id: true, payload: {}, published_at: null, updated_at: new Date().toISOString() },
    { onConflict: 'id' }
  );
  if (error) throw error;
}
