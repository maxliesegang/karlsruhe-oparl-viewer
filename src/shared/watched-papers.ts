import type { PaperState } from "./paper-state.ts";
import { WATCH_CHANGED_EVENT } from "./saved-searches.ts";

/** Papers watched one by one. Watched topics are the saved searches. */
export const WATCHED_PAPERS_STORAGE_KEY = "gemeinderatsradar.watched-papers";
/** Recently changed papers opened since, so topics stop reporting them. */
export const SEEN_CHANGES_STORAGE_KEY = "gemeinderatsradar.seen-changes";
export const MAX_WATCHED_PAPERS = 100;

export interface WatchedPaper {
  /** URL form of the reference, such as `2026-0447`. */
  reference: string;
  title: string;
  /** The state the reader last saw; any difference to it is news. */
  seen: PaperState;
}

const text = (value: unknown): string =>
  typeof value === "string" ? value : "";

function read(storage: Storage, key: string): unknown {
  try {
    return JSON.parse(storage.getItem(key) ?? "null");
  } catch {
    return null;
  }
}

function write(storage: Storage, key: string, value: unknown): boolean {
  try {
    storage.setItem(key, JSON.stringify(value));
  } catch {
    return false;
  }
  if (typeof window !== "undefined")
    window.dispatchEvent(new Event(WATCH_CHANGED_EVENT));
  return true;
}

export function readWatchedPapers(storage: Storage): WatchedPaper[] {
  const stored = read(storage, WATCHED_PAPERS_STORAGE_KEY);
  if (!Array.isArray(stored)) return [];
  const papers = new Map<string, WatchedPaper>();
  for (const entry of stored) {
    const reference = text(entry?.reference);
    if (!reference || papers.has(reference)) continue;
    papers.set(reference, {
      reference,
      title: text(entry.title) || reference,
      seen: {
        changed: text(entry.seen?.changed),
        status: text(entry.seen?.status),
        meeting: text(entry.seen?.meeting),
      },
    });
  }
  return [...papers.values()];
}

export function writeWatchedPapers(
  storage: Storage,
  papers: readonly WatchedPaper[],
): boolean {
  return write(storage, WATCHED_PAPERS_STORAGE_KEY, papers);
}

export function removeWatchedPaper(
  papers: readonly WatchedPaper[],
  reference: string,
): WatchedPaper[] {
  return papers.filter((paper) => paper.reference !== reference);
}

/** Replaces the seen states; papers without a published state keep theirs. */
export function markPapersSeen(
  papers: readonly WatchedPaper[],
  states: Readonly<Record<string, PaperState>>,
): WatchedPaper[] {
  return papers.map((paper) => ({
    ...paper,
    seen: states[paper.reference] ?? paper.seen,
  }));
}

/** Reference → the change (ISO time) that was already seen. */
export type SeenChanges = Record<string, string>;

export function readSeenChanges(storage: Storage): SeenChanges {
  const stored = read(storage, SEEN_CHANGES_STORAGE_KEY);
  return stored && typeof stored === "object" && !Array.isArray(stored)
    ? (stored as SeenChanges)
    : {};
}

/**
 * Notes an opened paper only while a topic could still report it: a change no
 * newer than the oldest checkpoint is dropped, which also keeps the list short.
 */
export function addSeenChange(
  seen: SeenChanges,
  reference: string,
  changed: string,
  checkpoints: readonly string[],
): SeenChanges {
  if (!checkpoints.length) return {};
  const oldest = [...checkpoints].sort()[0]!;
  return Object.fromEntries(
    Object.entries({ ...seen, [reference]: changed }).filter(
      ([, at]) => at > oldest,
    ),
  );
}

export function writeSeenChanges(storage: Storage, seen: SeenChanges): boolean {
  return write(storage, SEEN_CHANGES_STORAGE_KEY, seen);
}
