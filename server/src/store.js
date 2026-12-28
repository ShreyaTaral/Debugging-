import { readFileSync, writeFileSync, renameSync, existsSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const DATA_DIR = join(__dirname, '..', 'data');
const PARTICIPANTS_PATH = join(DATA_DIR, 'participants.json');
const PARTICIPANTS_TMP = join(DATA_DIR, 'participants.json.tmp');

let participants = new Map(); // participantId → record
let tokenMap = new Map();     // token → participantId

export function loadStore() {
  if (!existsSync(PARTICIPANTS_PATH)) {
    participants = new Map();
    tokenMap = new Map();
    console.log('[hawkins] no participants file yet — starting fresh');
    return;
  }
  try {
    const raw = readFileSync(PARTICIPANTS_PATH, 'utf-8');
    const obj = JSON.parse(raw);
    participants = new Map();
    tokenMap = new Map();
    for (const [id, record] of Object.entries(obj)) {
      participants.set(id, record);
      if (record.token) tokenMap.set(record.token, id);
    }
    console.log(`[hawkins] loaded ${participants.size} participant(s) from disk`);
  } catch (err) {
    console.error('[hawkins] failed to load participants:', err.message);
    console.warn('[hawkins] starting empty — participants.json may be corrupt');
    participants = new Map();
    tokenMap = new Map();
  }
}

function persist() {
  // Atomic write: write tmp file, then rename → either old or new, never partial
  const obj = Object.fromEntries(participants.entries());
  const json = JSON.stringify(obj, null, 2);
  try {
    writeFileSync(PARTICIPANTS_TMP, json, 'utf-8');
    renameSync(PARTICIPANTS_TMP, PARTICIPANTS_PATH);
  } catch (err) {
    console.error('[hawkins] failed to persist participants:', err.message);
  }
}

export function getParticipantByToken(token) {
  const id = tokenMap.get(token);
  return id ? participants.get(id) : null;
}

export function saveParticipant(record) {
  participants.set(record.participantId, record);
  if (record.token) tokenMap.set(record.token, record.participantId);
  persist();
}

export function findParticipantByUsername(username) {
  const lower = username.toLowerCase();
  for (const p of participants.values()) {
    if (p.username.toLowerCase() === lower) return p;
  }
  return null;
}

export function listAllParticipants() {
  return Array.from(participants.values());
}

export function resetStore() {
  participants = new Map();
  tokenMap = new Map();
  persist();
  console.log('[hawkins] store reset');
}

export function getParticipantById(id) {
  return participants.get(id) || null;
}

// ================= EVENT CONTROL (LOBBY) =================
const EVENT_PATH = join(DATA_DIR, 'event.json');
const EVENT_TMP = join(DATA_DIR, 'event.json.tmp');
let eventControl = { started: false, startedAt: null };

export function loadEventControl() {
  if (!existsSync(EVENT_PATH)) {
    eventControl = { started: false, startedAt: null };
    return;
  }
  try {
    const parsed = JSON.parse(readFileSync(EVENT_PATH, 'utf-8'));
    eventControl = {
      started: !!parsed?.started,
      startedAt: parsed?.startedAt ?? null,
    };
  } catch {
    eventControl = { started: false, startedAt: null };
  }
  console.log(`[hawkins] event control loaded — started: ${!!eventControl.started}`);
}

function persistEvent() {
  try {
    const json = JSON.stringify(eventControl, null, 2);
    writeFileSync(EVENT_TMP, json, 'utf-8');
    renameSync(EVENT_TMP, EVENT_PATH);
  } catch (err) {
    console.error('[hawkins] failed to persist event control:', err.message);
  }
}

export function isEventStarted() {
  return !!eventControl.started;
}

export function getEventControl() {
  return { ...eventControl };
}

export function setEventStarted(started) {
  eventControl = {
    started: !!started,
    startedAt: started ? (eventControl.startedAt || Date.now()) : null,
  };
  persistEvent();
  return { ...eventControl };
}

export function resetEventControl() {
  eventControl = { started: false, startedAt: null };
  persistEvent();
}