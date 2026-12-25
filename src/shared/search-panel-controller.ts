import {
  getPagefindChanges,
  loadPagefindModule,
  searchPapers,
  type PagefindModule,
  type PagefindSearchResult,
  type PagefindResultData,
} from "./pagefind-client";
import {
  effectiveSort,
  dateRangeLabel,
  filterLabels,
  referenceKey,
  filterFields,
  invalidDateRange,
  parseSearchState,
  serializeSearchState,
  type FilterField,
  type SearchState,
} from "./search-state";
import {
  getBrowserStorage,
  readSavedSearches,
  writeSavedSearches,
  upsertSavedSearch,
  markSavedSearchViewed,
  isSameSavedSearchQuery,
  savedSearchKey,
  MAX_SAVED_SEARCHES,
  removeSavedSearch,
  SAVED_SEARCHES_STORAGE_KEY,
} from "./saved-searches";
import {
  buildSearchCardView,
  excerptBodyStart,
  startsMidSentence,
  excerptLeadStart,
  summaryFromContent,
} from "./search-presentation";
import { readSeenChanges, readWatchedPapers } from "./watched-papers";
export type { SearchSortMode } from "./search-state";
import { SEARCH_RESULT_BATCH_SIZE } from "./search-state";
/** News marked in the list of a watched topic. */
const MAX_MARKED_NEWS = 50;
function element(tag: string, className: string, text: string): HTMLElement {
  const el = document.createElement(tag);
  el.className = className;
  el.textContent = text;
  return el;
}
/** Remove the first `count` characters of text, keeping the markup intact. */
function dropLeadingText(el: HTMLElement, count: number): void {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let node: Node | null;
  while (count > 0 && (node = walker.nextNode())) {
    const length = node.textContent?.length ?? 0;
    node.textContent = node.textContent!.slice(Math.min(count, length));
    count -= length;
  }
}
/** Pagefind's highlighted excerpt when a body match remains, otherwise the AI
 * summary; one muted line either way, so cards stay uniform. */
function cardText(
  data: PagefindResultData,
  state: SearchState,
): HTMLElement | undefined {
  const meta = data.meta ?? {};
  if (
    state.q &&
    data.excerpt &&
    referenceKey(state.q) !== referenceKey(meta["paper-reference"] ?? "")
  ) {
    const excerpt = element("span", "search-result-excerpt", "");
    // Pagefind supplies escaped document text with mark tags. Remove only a
    // leading repeated title / interface labels; retain actual body matches.
    excerpt.innerHTML = data.excerpt;
    dropLeadingText(
      excerpt,
      excerptBodyStart(excerpt.textContent ?? "", meta.title ?? ""),
    );
    // Trimming can leave a mark empty or with punctuation only.
    const mark = [...excerpt.querySelectorAll("mark")].find((m) =>
      /[\p{L}\p{N}]/u.test(m.textContent ?? ""),
    );
    if (mark) {
      // The excerpt is clamped to two lines; start shortly before the first
      // highlight so it is not cut off on narrow screens.
      const range = document.createRange();
      range.setStart(excerpt, 0);
      range.setEndBefore(mark);
      const text = excerpt.textContent ?? "";
      dropLeadingText(excerpt, excerptLeadStart(text, range.toString().length));
      if (startsMidSentence(excerpt.textContent ?? "")) excerpt.prepend("… ");
      return excerpt;
    }
  }
  const summary = summaryFromContent(data.content ?? "", data.anchors ?? []);
  if (!summary) return undefined;
  const text = element("span", "search-result-excerpt", "");
  text.title = "KI-generierte Zusammenfassung – kann Fehler enthalten";
  // "KI" stays visible; the hidden rest completes "KI-Zusammenfassung:".
  const badge = element("span", "search-result-ai", "KI");
  badge.append(element("span", "visually-hidden", "-Zusammenfassung: "));
  text.append(badge, summary);
  return text;
}
/** The browser twin of `SearchResultCard.astro`; keep the markup identical. */
function card(
  data: PagefindResultData,
  state: SearchState,
  isNew: boolean,
): HTMLElement {
  const meta = data.meta ?? {};
  const view = buildSearchCardView(
    {
      title: meta.title,
      reference: meta["paper-reference"],
      type: meta["paper-type"],
      date: meta["paper-date"],
      modified: meta["paper-modified"],
      organizations: meta["paper-organizations"],
      submitters: meta["paper-submitters"],
      districts: meta["paper-districts"],
      status: meta["paper-status"],
    },
    effectiveSort(state),
  );
  const li = element("li", "search-result", "");
  const link = document.createElement("a");
  link.className = "search-result-link";
  link.href = data.url ?? "#";
  link.append(element("span", "search-result-title", view.title));
  const identifiers = element("span", "search-result-identifiers", "");
  // Only in the browser: news depends on what this visitor watches.
  if (isNew)
    identifiers.append(element("span", "search-result-new", "Neu"), " ");
  if (view.reference)
    identifiers.append(
      element("span", "search-result-reference", view.reference),
      " · ",
    );
  identifiers.append(view.identifiers);
  if (view.identifiersTitle) identifiers.title = view.identifiersTitle;
  if (view.status)
    identifiers.append(
      " · ",
      element(
        "span",
        `search-result-status status-${view.status.tone}`,
        view.status.label,
      ),
    );
  link.append(identifiers);
  const text = cardText(data, state);
  if (text) link.append(text);
  if (view.context) {
    // Who the paper comes from is the one fixed point to scan for, so it gets
    // the card's only pill; districts stay plain text beside it.
    const { districts, origin, title } = view.context;
    const context = element("span", "search-result-context", districts);
    if (origin) context.append(element("span", "search-result-origin", origin));
    context.title = title;
    context.setAttribute("aria-label", title);
    link.append(context);
  }
  li.append(link);
  return li;
}
export function initSearchPanel(): void {
  const root = document.querySelector<HTMLElement>("[data-search-panel]");
  if (!root) return;
  const input = root.querySelector<HTMLInputElement>("[data-search-input]")!;
  const status = root.querySelector<HTMLElement>("[data-search-status]")!;
  const announcer = root.querySelector<HTMLElement>("[data-search-announce]")!;
  const retry = root.querySelector<HTMLButtonElement>("[data-retry]")!;
  const list = root.querySelector<HTMLElement>("[data-search-results]")!;
  const active = root.querySelector<HTMLElement>("[data-active-filters]")!;
  const progress = root.querySelector<HTMLElement>("[data-search-progress]")!;
  const more = root.querySelector<HTMLButtonElement>(
    "[data-search-load-trigger]",
  )!;
  const watch = root.querySelector<HTMLButtonElement>("[data-watch-search]")!;
  const sort = root.querySelector<HTMLSelectElement>("[data-sort]")!;
  const toggle = root.querySelector<HTMLButtonElement>("[data-filter-toggle]")!;
  const panel = root.querySelector<HTMLElement>("[data-filter-panel]")!;
  const dateError = root.querySelector<HTMLElement>("[data-date-error]")!;
  const scope = JSON.parse(root.dataset.scope ?? "{}") as Partial<SearchState>;
  const storage = getBrowserStorage();
  // Seen up to the data's age, not the clock: see `asOf` in `search-index.ts`.
  const asOf = root.dataset.asOf ? new Date(root.dataset.asOf) : new Date();
  const control = (field: string) =>
    root.querySelector<HTMLInputElement | HTMLSelectElement>(
      `#search-${field}`,
    )!;
  let state = parseSearchState(new URLSearchParams(location.search));
  /** Where each watched topic stood when it was first shown on this page, so
   * its news stays marked while the visitor changes the sorting. */
  const checkpoints = new Map<string, string>();
  let fresh = new Set<string | undefined>();
  let results: PagefindSearchResult[] = [],
    rendered = 0,
    token = 0,
    loading = false,
    successful = false,
    // Typing pushes one history entry, then refines it in place, so Back
    // leaves the search instead of replaying every pause.
    typing = false,
    countText = "",
    chipKey = "",
    retryAction: () => void = () => {};
  let timer: ReturnType<typeof setTimeout>,
    dateTimer: ReturnType<typeof setTimeout>,
    announceTimer: ReturnType<typeof setTimeout>;
  const start = root.querySelectorAll<HTMLElement>("[data-search-start]");
  // The index is ~800 KB, so it loads with the first search, not the page. A
  // failed import is forgotten by `loadPagefindModule`, so a retry starts over.
  const loadPagefind = () => loadPagefindModule(root.dataset.baseUrl ?? "/");
  /** Fetch the index while the visitor is still typing or picking a filter. */
  const warmUp = () =>
    void loadPagefind()
      .then((module) => module.filters())
      .catch(() => {});
  /** The visible status updates at once; screen readers hear only the result
   * that is still current once typing settles. */
  function announce(text: string, delay = 900) {
    clearTimeout(announceTimer);
    announceTimer = setTimeout(() => {
      announcer.textContent = "";
      requestAnimationFrame(() => (announcer.textContent = text));
    }, delay);
  }
  const userSet = (field: FilterField) =>
    Boolean(state[field]) && !scope[field];
  function optionLabel(
    field: "district" | "faction" | "committee" | "type",
  ): string {
    const select = control(field) as HTMLSelectElement;
    return select.selectedOptions[0]?.textContent ?? state[field];
  }
  function chip(text: string, clear: () => void): HTMLButtonElement {
    const button = document.createElement("button");
    button.type = "button";
    button.append(text, element("span", "chip-remove", "×"));
    button.setAttribute("aria-label", `${text} entfernen`);
    button.onclick = () => {
      const index = [...active.querySelectorAll("button")].indexOf(button);
      clear();
      typing = false;
      sync();
      // Keep keyboard users in the chip row: next chip, else previous one.
      const buttons = active.querySelectorAll("button");
      (buttons[index] ?? buttons[index - 1] ?? toggle).focus();
      void run("push");
    };
    return button;
  }
  function renderChips() {
    const chips: HTMLElement[] = [];
    for (const field of ["district", "faction"] as const) {
      if (!state[field]) continue;
      const label = optionLabel(field);
      if (scope[field]) {
        const span = element("span", "search-scope", `Nur ${label}`);
        span.title = `Diese Seite zeigt nur Vorlagen ${field === "district" ? "dieses Stadtteils" : "dieser Fraktion"}.`;
        chips.push(span);
      } else
        chips.push(
          chip(`${filterLabels[field]}: ${label}`, () => (state[field] = "")),
        );
    }
    const dates = dateRangeLabel(state);
    if (dates)
      chips.push(
        chip(dates, () => {
          state.from = "";
          state.to = "";
        }),
      );
    for (const field of ["committee", "type"] as const)
      if (state[field])
        chips.push(
          chip(`${filterLabels[field]}: ${optionLabel(field)}`, () => {
            state[field] = "";
          }),
        );
    // Rebuild only when the chips change, so focus inside the row survives.
    const key = chips.map((c) => c.textContent).join("|");
    if (key === chipKey) return;
    chipKey = key;
    active.replaceChildren(...chips);
  }
  const isWatched = () =>
    readSavedSearches(storage!).some((search) =>
      isSameSavedSearchQuery(search.state, state),
    );
  function syncWatch() {
    const watchable =
      Boolean(storage) &&
      (Boolean(state.q) || filterFields.some((field) => state[field]));
    const watched = watchable && isWatched();
    watch.hidden = !watchable;
    watch.disabled = !successful;
    watch.setAttribute("aria-pressed", String(watched));
    watch.querySelector("[data-watch-label]")!.textContent = watched
      ? "Beobachtet"
      : "Beobachten";
  }
  function sync(updateInput = false) {
    Object.assign(state, scope);
    if (updateInput) input.value = state.q;
    // The select shows the order in effect. An explicit choice stays in the
    // state (and URL) until reset, so relevance returns once text is typed.
    sort.value = effectiveSort(state);
    sort.querySelector<HTMLOptionElement>('[value="relevance"]')!.disabled =
      !state.q;
    root.querySelector<HTMLButtonElement>("[data-search-clear]")!.hidden =
      !state.q;
    for (const field of filterFields) {
      const el = control(field);
      if (
        el instanceof HTMLSelectElement &&
        state[field] &&
        !scope[field] &&
        !Array.from(el.options).some((option) => option.value === state[field])
      )
        state[field] = "";
      el.value = state[field];
      // The page itself fixes this field; there is nothing to choose.
      if (scope[field]) el.closest<HTMLElement>(".filter-group")!.hidden = true;
    }
    // The page scope is not a filter the visitor set.
    const count = [
      userSet("district"),
      userSet("faction"),
      state.from || state.to,
      userSet("committee"),
      userSet("type"),
    ].filter(Boolean).length;
    const counter = root.querySelector<HTMLElement>("[data-filter-count]")!;
    counter.textContent = String(count);
    counter.hidden = !count;
    toggle.setAttribute(
      "aria-label",
      count ? `Filter, ${count} aktiv` : "Filter",
    );
    const invalid = invalidDateRange(state);
    for (const field of ["from", "to"] as const)
      control(field).setAttribute("aria-invalid", String(invalid));
    dateError.hidden = !invalid;
    renderChips();
    // Entry points for browsing; they give way once there is a search.
    const searching =
      Boolean(state.q || state.sort) || filterFields.some(userSet);
    for (const element of start) element.hidden = searching;
    root.querySelector<HTMLElement>("[data-reset-row]")!.hidden =
      !state.sort && !filterFields.some(userSet);
    syncWatch();
  }
  function showError(text: string, action: () => void) {
    status.textContent = text;
    announce(text, 0);
    retryAction = action;
    retry.hidden = false;
  }
  async function batch(replace = false) {
    if (loading) return;
    loading = true;
    const current = token,
      snapshot = { ...state };
    more.disabled = true;
    try {
      const next = results.slice(rendered, rendered + SEARCH_RESULT_BATCH_SIZE);
      const entries = await Promise.all(next.map((r) => r.data!()));
      if (current !== token) return;
      rendered += entries.length;
      const cards = entries.map((data, index) =>
        card(data, snapshot, fresh.has(next[index]!.id)),
      );
      if (replace) list.replaceChildren(...cards);
      else list.append(...cards);
      more.hidden = progress.hidden = rendered >= results.length;
      progress.textContent = `${rendered.toLocaleString("de-DE")} von ${results.length.toLocaleString("de-DE")} angezeigt`;
    } finally {
      loading = false;
      more.disabled = false;
    }
  }
  function clearResults() {
    list.replaceChildren();
    results = [];
    rendered = 0;
    more.hidden = progress.hidden = true;
  }
  function markViewed() {
    if (storage && isWatched())
      writeSavedSearches(
        storage,
        markSavedSearchViewed(readSavedSearches(storage), state, asOf),
      );
  }
  /** Ids of a watched topic's changes since the last visit, newest first. */
  async function findNews(module: PagefindModule) {
    if (!storage) return [];
    const topic = readSavedSearches(storage).find((search) =>
      isSameSavedSearchQuery(search.state, state),
    );
    if (!topic) return [];
    const key = savedSearchKey(state);
    const since = checkpoints.get(key) ?? topic.lastViewedAt;
    checkpoints.set(key, since);
    const seen = readSeenChanges(storage);
    const changes = await getPagefindChanges(
      module,
      { ...state },
      since,
      MAX_MARKED_NEWS,
    ).catch(() => []);
    return changes
      .filter(({ at, meta }) => {
        const reference = (meta["paper-reference"] ?? "").replaceAll("/", "-");
        return (seen[reference] ?? "") < at;
      })
      .map(({ id }) => id);
  }
  async function run(mode: "push" | "replace" = "replace") {
    const current = ++token;
    successful = false;
    retry.hidden = true;
    sync();
    // Scope comes from the page path, so the URL does not repeat it.
    const visible = { ...state };
    for (const field of Object.keys(scope) as (keyof SearchState)[])
      visible[field] = "";
    const query = serializeSearchState(visible);
    const url = `${location.pathname}${query ? `?${query}` : ""}${location.hash}`;
    if (url !== `${location.pathname}${location.search}${location.hash}`)
      history[mode === "push" ? "pushState" : "replaceState"](null, "", url);
    if (invalidDateRange(state)) {
      clearResults();
      const text =
        "Bitte einen gültigen Zeitraum angeben: Von muss vor oder am Bis-Datum liegen.";
      status.textContent = text;
      announce(text, 0);
      root.setAttribute("aria-busy", "false");
      return;
    }
    // Earlier results stay (dimmed) until the new ones replace them.
    if (!list.childElementCount)
      status.textContent = "Vorlagen werden geladen …";
    root.setAttribute("aria-busy", "true");
    try {
      const module = await loadPagefind();
      const [found, news] = await Promise.all([
        searchPapers(module, { ...state }),
        findNews(module),
      ]);
      if (current !== token) return;
      fresh = new Set(news);
      // "Zuletzt geändert" goes by the paper's date, which a decision often
      // leaves alone; what the visitor came for still belongs on top.
      results =
        fresh.size && effectiveSort(state) === "modified"
          ? [
              ...found.filter(({ id }) => fresh.has(id)),
              ...found.filter(({ id }) => !fresh.has(id)),
            ]
          : found;
      rendered = 0;
      loading = false;
      await batch(true);
      if (current !== token) return;
      countText = `${results.length.toLocaleString("de-DE")} ${state.q ? "Treffer" : "Vorlagen"}${results.length ? "" : " – versuchen Sie andere Begriffe oder weniger Filter."}${fresh.size ? ` · ${fresh.size}${fresh.size >= MAX_MARKED_NEWS ? "+" : ""} neu` : ""}`;
      status.textContent = countText;
      announce(countText);
      successful = true;
      markViewed();
      syncWatch();
    } catch (error) {
      if (current !== token) return;
      console.warn("Search failed", error);
      clearResults();
      showError("Die Suche ist momentan nicht verfügbar.", () => {
        void run();
      });
    } finally {
      if (current === token) root.setAttribute("aria-busy", "false");
    }
  }
  /** The prerendered cards have no result set behind them; the first request
   * for more runs the search they stand for and continues from there. */
  async function nextBatch() {
    if (!results.length) {
      const expected = token + 1;
      more.disabled = true;
      await run();
      if (token !== expected || !successful) return;
    }
    await batch();
  }
  function loadMore() {
    retry.hidden = true;
    void nextBatch().catch(() =>
      showError(
        `${countText} · Weitere Treffer konnten nicht geladen werden.`,
        loadMore,
      ),
    );
  }
  input.addEventListener("input", () => {
    ++token;
    state.q = input.value.trim().replace(/\s+/g, " ");
    successful = false;
    watch.disabled = true;
    clearTimeout(timer);
    timer = setTimeout(() => {
      void run(typing ? "replace" : "push");
      typing = true;
    }, 180);
  });
  input.addEventListener("focus", warmUp, { once: true });
  toggle.addEventListener("click", warmUp, { once: true });
  input.addEventListener("blur", () => (typing = false));
  root.querySelector("form")!.addEventListener("submit", (event) => {
    event.preventDefault();
    clearTimeout(timer);
    void run(typing ? "replace" : "push");
    typing = false;
  });
  for (const field of filterFields) {
    const el = control(field);
    const apply = () => {
      clearTimeout(dateTimer);
      typing = false;
      if (state[field] === el.value) return;
      state[field] = el.value;
      void run("push");
    };
    if (field !== "from" && field !== "to") {
      el.addEventListener("change", apply);
      continue;
    }
    // Typing a year emits 0002, 0020, 0202 before 2024: wait for a full year
    // and a short pause, or for the field to lose focus.
    el.addEventListener("change", () => {
      clearTimeout(dateTimer);
      if (el.value && Number(el.value.slice(0, 4)) < 1000) return;
      dateTimer = setTimeout(apply, 500);
    });
    el.addEventListener("blur", apply);
  }
  toggle.addEventListener("click", () => {
    panel.hidden = !panel.hidden;
    toggle.setAttribute("aria-expanded", String(!panel.hidden));
  });
  sort.addEventListener("change", () => {
    typing = false;
    state.sort = sort.value as SearchState["sort"];
    void run("push");
  });
  root.querySelector("[data-reset]")!.addEventListener("click", () => {
    const q = state.q;
    typing = false;
    state = parseSearchState(new URLSearchParams());
    state.q = q;
    void run("push");
    // The reset row hides once nothing is left to reset; keep focus nearby.
    toggle.focus();
  });
  root.querySelector("[data-search-clear]")!.addEventListener("click", () => {
    typing = false;
    clearTimeout(timer);
    state.q = "";
    input.value = "";
    input.focus();
    void run("push");
  });
  retry.addEventListener("click", () => retryAction());
  more.addEventListener("click", loadMore);
  watch.addEventListener("click", () => {
    if (!storage || !successful) return;
    const searches = readSavedSearches(storage);
    const watched = isWatched();
    if (!watched && searches.length >= MAX_SAVED_SEARCHES) {
      const text = `${countText} · Es sind höchstens ${MAX_SAVED_SEARCHES} Themen möglich.`;
      status.textContent = text;
      announce(text, 0);
      return;
    }
    const written = writeSavedSearches(
      storage,
      watched
        ? removeSavedSearch(searches, state)
        : upsertSavedSearch(searches, state, new Date(), asOf),
    );
    syncWatch();
    if (
      written &&
      !watched &&
      !searches.length &&
      !readWatchedPapers(storage).length
    )
      status.textContent = `${countText} · Neues steht künftig im Menü unter „Beobachtet“.`;
    if (!written) status.textContent = `${countText} · Speichern nicht möglich`;
    announce(
      !written
        ? "Speichern nicht möglich."
        : watched
          ? "Wird nicht mehr beobachtet."
          : "Wird beobachtet. Neues steht im Menü unter Beobachtet.",
      0,
    );
  });
  window.addEventListener("storage", ({ key }) => {
    if (key === null || key === SAVED_SEARCHES_STORAGE_KEY) syncWatch();
  });
  window.addEventListener("popstate", () => {
    clearTimeout(timer);
    clearTimeout(dateTimer);
    typing = false;
    state = parseSearchState(new URLSearchParams(location.search));
    sync(true);
    void run();
  });
  // The page ships with the first cards of the unfiltered list. They are the
  // current results until the URL or the visitor asks for something else.
  const prerendered =
    list.childElementCount > 0 && !serializeSearchState(state);
  Object.assign(state, scope);
  if (prerendered && storage && isWatched()) {
    // The prerendered cards cannot mark news; replace them once it is known.
    sync(true);
    void run();
  } else if (prerendered) {
    countText = status.textContent?.trim() ?? "";
    successful = true;
    sync(true);
  } else {
    clearResults();
    sync(true);
    void run();
  }
  delete root.dataset.searching;
}
