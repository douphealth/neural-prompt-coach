import { ENGINE_VERSION, analyzePrompt, type AnalysisResult } from './promptAnalyzer';

export interface HistoryItem {
  id: string;
  prompt: string;
  timestamp: number;
  result: AnalysisResult;
}

export const HISTORY_KEY = 'promptgrade_history';
export const HISTORY_LIMIT = 50;
/** Longer texts in a history file are skipped: they are not prompts, and would fill the browser's storage. */
const MAX_PROMPT_CHARS = 100_000;

function readStored(): HistoryItem[] {
  try {
    const list = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
    return Array.isArray(list) ? list.filter((x) => x && typeof x.prompt === 'string') : [];
  } catch {
    return [];
  }
}

/**
 * Saved scans, newest first. Scans saved by an older engine are scored again with the current
 * one, so all numbers on screen can be compared. What is stored on the device is not changed.
 */
export function loadHistory(): HistoryItem[] {
  return readStored().map((item) =>
    item.result?.engineVersion === ENGINE_VERSION ? item : { ...item, result: analyzePrompt(item.prompt) },
  );
}

/** Adds a scan in front and keeps the last 50. */
export function addToHistory(prompt: string, result: AnalysisResult): void {
  try {
    const now = Date.now();
    localStorage.setItem(HISTORY_KEY, JSON.stringify([{ id: String(now), prompt, timestamp: now, result }, ...readStored()].slice(0, HISTORY_LIMIT)));
  } catch {
    /* history is optional */
  }
}

export function removeFromHistory(id: string): void {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(readStored().filter((x) => x.id !== id)));
  } catch {
    /* history is optional */
  }
}

/** The saved scans as the text of a file, for a backup or another device. Scores are left out: the same prompt always gets the same score. */
export function exportHistory(): string {
  const scans = readStored().map(({ prompt, timestamp }) => ({ prompt, timestamp }));
  return JSON.stringify({ app: 'PromptGrade', version: 1, exported_at: new Date().toISOString(), scans }, null, 2);
}

/**
 * Adds the scans of such a file to the saved ones and keeps the newest 50. Only the prompt and its time are taken
 * from the file; the score is worked out again here. Throws an Error with a sentence for the user.
 */
export function importHistory(text: string): { added: number; total: number } {
  let scans: unknown;
  try {
    const data = JSON.parse(text.replace(/^\uFEFF/, ''));
    scans = Array.isArray(data) ? data : data?.scans;
  } catch {
    /* said below */
  }
  if (!Array.isArray(scans)) throw new Error('This is not a PromptGrade history file.');

  const now = Date.now();
  const stored = readStored();
  const seen = new Set(stored.map((x) => `${x.timestamp} ${x.prompt}`));
  const fresh: { prompt: string; timestamp: number }[] = [];
  for (const scan of scans) {
    const prompt = typeof scan?.prompt === 'string' ? scan.prompt.trim() : '';
    if (!prompt || prompt.length > MAX_PROMPT_CHARS) continue;
    const timestamp = Number.isFinite(scan.timestamp) && scan.timestamp > 0 && scan.timestamp <= now ? scan.timestamp : now;
    const key = `${timestamp} ${prompt}`;
    if (seen.has(key)) continue;
    seen.add(key);
    fresh.push({ prompt, timestamp });
  }

  type Scan = { prompt: string; timestamp: number; saved?: HistoryItem };
  const all: Scan[] = [...stored.map((x) => ({ prompt: x.prompt, timestamp: x.timestamp || 0, saved: x })), ...fresh];
  let added = 0;
  const next = all
    .sort((a, b) => b.timestamp - a.timestamp)
    .slice(0, HISTORY_LIMIT)
    .map(({ prompt, timestamp, saved }): HistoryItem => {
      if (saved) return saved;
      added++;
      return { id: `${timestamp}-${Math.random().toString(36).slice(2, 10)}`, prompt, timestamp, result: analyzePrompt(prompt) };
    });
  if (added) {
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
    } catch {
      throw new Error('This browser has no room to keep these scans.');
    }
  }
  return { added, total: next.length };
}
