import {
  dateMatches,
  effectiveSort,
  invalidDateRange,
  referenceKey,
  type SearchState,
} from "./search-state.ts";
import { fuseQueryResults, rankResultsByPaperDate } from "./search-ranking.ts";
import { expandQuery } from "./search-synonyms.ts";
import { latestPaperChange } from "./paper-state.ts";
import { getDateTimestamp } from "./utils.ts";

export interface PagefindResultData {
  url?: string;
  excerpt?: string;
  content?: string;
  anchors?: { id?: string; location?: number }[];
  meta?: Record<string, string | undefined>;
  word_count?: number;
}

export interface PagefindSearchResult {
  id?: string;
  /** Pagefind's relevance score (`balanced_score`), descending in `results`. */
  score?: number;
  data?: () => Promise<PagefindResultData>;
}

export interface PagefindSearchOptions {
  sort?: Record<string, "asc" | "desc">;
  filters?: Record<string, string | { any: string[] }>;
}

interface PagefindSearchResponse {
  results?: PagefindSearchResult[];
}

export interface PagefindFreshnessStats {
  total: number;
  newCount: number;
  updatedCount: number;
}

export interface PagefindModule {
  search: (
    term: string | null,
    options?: PagefindSearchOptions,
  ) => Promise<PagefindSearchResponse>;
  /** Loads the index chunks a search would need, without searching. */
  preload?: (term: string) => Promise<unknown>;
  filters: () => Promise<Record<string, Record<string, number>>>;
  options?: (options: Record<string, unknown>) => Promise<void>;
}

const pagefindModulePromises = new Map<string, Promise<PagefindModule>>();

function getPagefindBundlePath(baseUrl: string): string {
  const normalizedBaseUrl = baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`;
  return `${normalizedBaseUrl}pagefind/`;
}

export async function loadPagefindModule(
  baseUrl: string,
): Promise<PagefindModule> {
  const bundlePath = getPagefindBundlePath(baseUrl);
  let modulePromise = pagefindModulePromises.get(bundlePath);

  if (!modulePromise) {
    const moduleUrl = `${bundlePath}pagefind.js`;
    modulePromise = import(/* @vite-ignore */ moduleUrl).then(
      (module) => module as PagefindModule,
      (error) => {
        // Forget the failure so a retry can load the bundle again.
        pagefindModulePromises.delete(bundlePath);
        throw error;
      },
    );
    pagefindModulePromises.set(bundlePath, modulePromise);
  }

  return modulePromise;
}

const LETTERS = [..."abcdefghijklmnopqrstuvwxyzäöüß"];
/** Next letters, also after a linking "s" ("Verkehr-s-sicherheit"): so many
 * compounds share it that they span several chunks of their own. */
const CONTINUATIONS = [...LETTERS, ...LETTERS.map((letter) => `s${letter}`)];

/**
 * Loads the index chunks holding longer words that start with a typed word.
 *
 * Pagefind loads only the chunk whose range contains the term. Words that
 * extend it but sit in a following chunk are silently missing: "Klima" found
 * 1,109 papers, "Klimaschutz" alone 4,579. Preloading the word plus each
 * possible continuation reaches those chunks; ones already loaded cost nothing.
 * Words under three letters are skipped, they would pull in too much of the
 * index. Remove this once https://github.com/Pagefind/pagefind/pull/1358 is
 * released; `npm run test:search-completeness` tells whether that is safe.
 */
async function preloadLongerWords(
  pagefind: PagefindModule,
  term: string,
): Promise<void> {
  if (!pagefind.preload) return;
  const words = new Set(
    term.toLocaleLowerCase("de-DE").match(/\p{L}{3,}/gu) ?? [],
  );
  await Promise.all(
    [...words].flatMap((word) =>
      CONTINUATIONS.map((letters) => pagefind.preload!(word + letters)),
    ),
  ).catch(() => {
    // Only completeness is at stake; the search itself reports real failures.
  });
}

export async function searchPapers(
  pagefind: PagefindModule,
  state: SearchState,
  extraFilters: NonNullable<PagefindSearchOptions["filters"]> = {},
): Promise<PagefindSearchResult[]> {
  if (invalidDateRange(state)) throw new Error("Ungültiger Datumsbereich");
  const available = await pagefind.filters();
  const filters: NonNullable<PagefindSearchOptions["filters"]> = {
    ...extraFilters,
  };
  for (const field of ["district", "faction", "committee", "type"] as const) {
    if (state[field]) filters[field] = state[field];
  }
  if (state.from || state.to) {
    const days = Object.keys(available.day ?? {}).filter((day) =>
      dateMatches(day, state),
    );
    if (!days.length) return [];
    filters.day = { any: days };
  }
  const reference = referenceKey(state.q);
  const exactReference = Boolean(state.q && available.reference?.[reference]);
  if (exactReference) filters.reference = reference;
  const term = exactReference ? null : state.q || null;
  const sort = effectiveSort(state);
  const variants = term ? expandQuery(term) : [];
  if (term) await preloadLongerWords(pagefind, [term, ...variants].join(" "));
  if (term && variants.length)
    return searchExpanded(pagefind, [term, ...variants], filters, sort);
  const response = await pagefind.search(term, {
    filters,
    ...(sort === "date"
      ? { sort: { date: "desc" as const } }
      : sort === "modified"
        ? { sort: { changed: "asc" as const } }
        : {}),
  });
  const results = response.results ?? [];
  if (sort !== "relevance" || results.length < 2 || exactReference)
    return results;
  const byDate = await pagefind.search(term, {
    filters,
    sort: { date: "desc" },
  });
  return rankResultsByPaperDate(results, byDate.results ?? []);
}

/**
 * Searches the query and its synonym variants, then merges them into one
 * list (see `search-synonyms.ts`). Pagefind cannot OR terms or sort a merged
 * set, so the order comes from one browse search over the same filters,
 * sorted the requested way. That list holds only ids and scores, no
 * fragments. For relevance it supplies the recency ranks of the blend, just
 * as the date-sorted text search does on the single-query path.
 */
async function searchExpanded(
  pagefind: PagefindModule,
  terms: readonly string[],
  filters: NonNullable<PagefindSearchOptions["filters"]>,
  sort: ReturnType<typeof effectiveSort>,
): Promise<PagefindSearchResult[]> {
  const lists = await Promise.all(
    terms.map(async (term) => {
      const response = await pagefind.search(term, { filters });
      return response.results ?? [];
    }),
  );
  const fused = fuseQueryResults(lists);
  if (sort === "relevance" && fused.length < 2) return fused;

  const ordered = await pagefind.search(null, {
    filters,
    sort: sort === "modified" ? { changed: "asc" } : { date: "desc" },
  });
  const byId = new Map(fused.map((result) => [result.id, result]));
  const sorted = (ordered.results ?? []).flatMap((result) => {
    const match = byId.get(result.id);
    return match ? [match] : [];
  });
  if (sort === "relevance") return rankResultsByPaperDate(fused, sorted);
  // Fused results the browse search did not return (none expected with
  // identical filters) are kept at the end rather than dropped.
  const seen = new Set(sorted);
  return [...sorted, ...fused.filter((result) => !seen.has(result))];
}

export async function getPagefindFreshnessStats(
  baseUrl: string,
  state: SearchState,
  since: string,
): Promise<PagefindFreshnessStats> {
  const pagefind = await loadPagefindModule(baseUrl);
  const matches = await searchPapers(pagefind, state);
  let newCount = 0,
    updatedCount = 0;
  for await (const { kind } of recentPaperChanges(pagefind, state, since)) {
    if (kind === "new") newCount++;
    else updatedCount++;
  }
  return { total: matches.length, newCount, updatedCount };
}

export interface PagefindPaperChange {
  /** Pagefind's result id, the same in every search of one index. */
  id?: string;
  kind: "new" | "decided" | "updated";
  /** Creation, genuine modification or recorded result: the latest. */
  at: string;
  meta: NonNullable<PagefindResultData["meta"]>;
}

/** The latest changes since a checkpoint, at most `limit` of them. */
export async function getPagefindChanges(
  pagefind: PagefindModule,
  state: SearchState,
  since: string,
  limit: number,
): Promise<PagefindPaperChange[]> {
  const changes: PagefindPaperChange[] = [];
  for await (const change of recentPaperChanges(pagefind, state, since)) {
    changes.push(change);
    if (changes.length >= limit) break;
  }
  return changes;
}

async function* recentPaperChanges(
  pagefind: PagefindModule,
  state: SearchState,
  since: string,
): AsyncGenerator<PagefindPaperChange> {
  const available = await pagefind.filters();
  const days = Object.keys(available.freshness ?? {}).filter(
    (day) => day >= since.slice(0, 10),
  );
  const recent = days.length
    ? await searchPapers(
        pagefind,
        { ...state, sort: "modified" },
        { freshness: { any: days } },
      )
    : [];
  const cutoff = getDateTimestamp(since) ?? 0;
  // Only potentially changed fragments are loaded, newest first, and callers
  // stop early instead of counting every matching paper.
  for (let offset = 0; offset < recent.length; offset += 20) {
    const entries = await Promise.all(
      recent.slice(offset, offset + 20).map((result) => result.data?.()),
    );
    for (const [index, data] of entries.entries()) {
      const meta = data?.meta ?? {};
      const at = latestPaperChange(
        meta["paper-created"],
        meta["paper-modified"],
        meta["paper-result"],
      );
      if ((getDateTimestamp(at) ?? 0) <= cutoff) continue;
      const created = getDateTimestamp(meta["paper-created"]) ?? 0;
      const decided = getDateTimestamp(meta["paper-result"]) ?? 0;
      yield {
        id: recent[offset + index]!.id,
        kind:
          created > cutoff ? "new" : decided > cutoff ? "decided" : "updated",
        at,
        meta,
      };
    }
  }
}
