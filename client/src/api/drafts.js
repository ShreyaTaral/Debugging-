// Local draft merge — autosaves in-progress answers to localStorage so a
// browser crash, reload, or closed tab never loses typed code.
//
// Lifecycle:
//   readDraft(qid)   -> restored when the question mounts (crash resume)
//   writeDraft(...)  -> debounced while the participant types
//   clearDraft(qid)  -> after the answer is successfully submitted
const PREFIX = 'hawkins_draft_';

export function readDraft(qid) {
  if (!qid) return null;
  try {
    return localStorage.getItem(PREFIX + qid);
  } catch {
    return null;
  }
}

export function writeDraft(qid, value) {
  if (!qid) return;
  try {
    if (value == null || String(value).trim() === '') localStorage.removeItem(PREFIX + qid);
    else localStorage.setItem(PREFIX + qid, String(value));
  } catch {
    /* storage blocked — drafts are best-effort */
  }
}

export function clearDraft(qid) {
  if (!qid) return;
  try {
    localStorage.removeItem(PREFIX + qid);
  } catch {
    /* ignore */
  }
}
