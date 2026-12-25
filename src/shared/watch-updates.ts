import {
  getPagefindChanges,
  loadPagefindModule,
  type PagefindPaperChange,
} from "./pagefind-client.ts";
import {
  describePaperChange,
  paperStateShard,
  type PaperChange,
  type PaperState,
} from "./paper-state.ts";
import { getCardStatus } from "./paper-status.ts";
import {
  getBrowserStorage,
  readSavedSearches,
  SAVED_SEARCHES_STORAGE_KEY,
  savedSearchKey,
  WATCH_CHANGED_EVENT,
  type SavedSearch,
} from "./saved-searches.ts";
import type { SearchState } from "./search-state.ts";
import {
  readSeenChanges,
  readWatchedPapers,
  SEEN_CHANGES_STORAGE_KEY,
  WATCHED_PAPERS_STORAGE_KEY,
  type SeenChanges,
  type WatchedPaper,
} from "./watched-papers.ts";

/** Counts stop here and read "9+"; it also bounds what a check downloads. */
export const MAX_COUNT = 9;
const CACHE_KEY = "gemeinderatsradar.watch-cache";
const CACHE_MS = 10 * 60 * 1000;

export interface WatchUpdate extends PaperChange {
  reference: string;
  title: string;
  at: string;
  /** The topic that reports it; absent for a paper watched on its own. */
  topic?: SearchState;
}

export interface WatchUpdates {
  /** Each paper once: watched papers first, then topics, newest first. */
  items: WatchUpdate[];
  count: string;
  /** Number of news per topic, keyed by `savedSearchKey`. */
  topicCounts: Map<string, string>;
  /** Published states of the watched papers, by reference. */
  states: Record<string, PaperState>;
  /** Some check failed, so "nothing new" cannot be claimed. */
  incomplete: boolean;
}

export function formatCount(count: number): string {
  if (!count) return "";
  return count > MAX_COUNT ? `${MAX_COUNT}+` : String(count);
}

/** Combines the raw checks into what the pages show. */
export function mergeWatchUpdates(
  papers: readonly WatchedPaper[],
  states: Record<string, PaperState>,
  topics: readonly {
    search: SavedSearch;
    changes: readonly PagefindPaperChange[];
  }[],
  seen: SeenChanges,
): Omit<WatchUpdates, "incomplete"> {
  const own: WatchUpdate[] = papers.flatMap(({ reference, title, seen }) => {
    const current = states[reference];
    const change = current && describePaperChange(seen, current);
    return change ? [{ ...change, reference, title, at: current.changed }] : [];
  });
  const topicCounts = new Map<string, string>();
  const found: WatchUpdate[] = [];
  for (const { search, changes } of topics) {
    const news = changes.flatMap(({ kind, at, meta }) => {
      const reference = (meta["paper-reference"] ?? "").replaceAll("/", "-");
      if (!reference || (seen[reference] ?? "") >= at) return [];
      return [
        {
          reference,
          title: meta.title ?? reference,
          ...((kind === "decided" && getCardStatus(meta["paper-status"])) || {
            label: kind === "new" ? "Neu" : "Aktualisiert",
            tone: "",
          }),
          at,
          topic: search.state,
        },
      ];
    });
    topicCounts.set(savedSearchKey(search.state), formatCount(news.length));
    found.push(...news);
  }
  const newestFirst = (left: WatchUpdate, right: WatchUpdate) =>
    right.at.localeCompare(left.at);
  const unique = new Map<string, WatchUpdate>();
  for (const item of [...own.sort(newestFirst), ...found.sort(newestFirst)])
    if (!unique.has(item.reference)) unique.set(item.reference, item);
  const items = [...unique.values()];
  return { items, count: formatCount(items.length), topicCounts, states };
}

/**
 * Every link is a full page load, so results are kept for a few minutes per
 * tab. The key carries the checkpoint: looking at a topic renews only its entry.
 */
async function cached<T>(key: string, load: () => Promise<T>): Promise<T> {
  const read = (): Record<string, { at: number; value: T }> => {
    try {
      return JSON.parse(sessionStorage.getItem(CACHE_KEY) ?? "{}");
    } catch {
      return {};
    }
  };
  const isFresh = ({ at }: { at: number }) => Date.now() - at < CACHE_MS;
  const hit = read()[key];
  if (hit && isFresh(hit)) return hit.value;
  const value = await load();
  try {
    const entries = Object.entries(read()).filter(([, entry]) =>
      isFresh(entry),
    );
    sessionStorage.setItem(
      CACHE_KEY,
      JSON.stringify({
        ...Object.fromEntries(entries),
        [key]: { at: Date.now(), value },
      }),
    );
  } catch {
    // Without session storage every page checks again.
  }
  return value;
}

async function loadStates(
  baseUrl: string,
  papers: readonly WatchedPaper[],
): Promise<Record<string, PaperState>> {
  const references = papers.map(({ reference }) => reference).sort();
  if (!references.length) return {};
  return cached(`papers:${references.join(",")}`, async () => {
    const shards = await Promise.all(
      [...new Set(references.map(paperStateShard))].map(async (shard) => {
        const response = await fetch(
          `${baseUrl}vorlagen-stand/${shard}.json`,
          // A copy older than the page just read would report old news.
          { cache: "no-cache" },
        );
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return (await response.json()) as Record<string, PaperState>;
      }),
    );
    const all: Record<string, PaperState> = Object.assign({}, ...shards);
    return Object.fromEntries(
      references.flatMap((reference) =>
        all[reference] ? [[reference, all[reference]]] : [],
      ),
    );
  });
}

type Listener = (updates: WatchUpdates) => void;
const listeners = new Set<Listener>();
let latest: WatchUpdates | undefined;
let generation = 0;
let started = false;

async function refresh(storage: Storage): Promise<void> {
  const header = document.querySelector<HTMLElement>("[data-site-header]");
  const baseUrl = header?.dataset.baseUrl ?? "/";
  const current = ++generation;
  const papers = readWatchedPapers(storage);
  const searches = readSavedSearches(storage);
  const seen = readSeenChanges(storage);
  // Changes already seen are filtered out later, so load that many more.
  const limit = MAX_COUNT + 1 + Object.keys(seen).length;
  let incomplete = false;

  const checkTopic = async (search: SavedSearch) => {
    try {
      if (header?.dataset.pagefindEnabled !== "true") throw new Error();
      const changes = await cached(
        `topic:${savedSearchKey(search.state)}:${search.lastViewedAt}:${limit}`,
        async () =>
          getPagefindChanges(
            await loadPagefindModule(baseUrl),
            search.state,
            search.lastViewedAt,
            limit,
          ),
      );
      return { search, changes };
    } catch {
      // One unavailable topic must not hide the news of the others.
      incomplete = true;
      return { search, changes: [] };
    }
  };
  const [states, topics] = await Promise.all([
    loadStates(baseUrl, papers).catch(() => {
      incomplete = true;
      return {};
    }),
    Promise.all(searches.map(checkTopic)),
  ]);
  if (current !== generation) return;
  latest = {
    ...mergeWatchUpdates(papers, states, topics, seen),
    incomplete,
  };
  for (const listener of listeners) listener(latest);
}

/** Calls back with the current news now and whenever it changes. */
export function onWatchUpdates(listener: Listener): void {
  const storage = getBrowserStorage();
  if (!storage) return;
  listeners.add(listener);
  if (latest) listener(latest);
  if (started) return;
  started = true;
  const run = () => void refresh(storage);
  window.addEventListener(WATCH_CHANGED_EVENT, run);
  window.addEventListener("storage", ({ key }) => {
    if (
      key === null ||
      key === SAVED_SEARCHES_STORAGE_KEY ||
      key === WATCHED_PAPERS_STORAGE_KEY ||
      key === SEEN_CHANGES_STORAGE_KEY
    )
      run();
  });
  window.addEventListener("pageshow", ({ persisted }) => {
    if (persisted) run();
  });
  run();
}
