import {
  buildTopicUrl,
  getBrowserStorage,
  isSameSavedSearchQuery,
  MAX_SAVED_SEARCHES,
  readSavedSearches,
  removeSavedSearch,
  savedSearchKey,
  upsertSavedSearch,
  WATCH_CHANGED_EVENT,
  writeSavedSearches,
} from "./saved-searches.ts";
import { topicLabel } from "./search-state.ts";
import { buildPaperDetailUrl } from "./utils.ts";
import { createNewsItems, type SearchLabels } from "./watch-news.ts";
import { onWatchUpdates, type WatchUpdates } from "./watch-updates.ts";
import {
  markPapersSeen,
  readWatchedPapers,
  removeWatchedPaper,
  writeWatchedPapers,
} from "./watched-papers.ts";

const VISIBLE_NEWS = 10;

function createRow(options: {
  name: string;
  href: string;
  meta: string;
  isNew: boolean;
  onRemove: () => void;
}): HTMLLIElement {
  const item = document.createElement("li");
  const link = document.createElement("a");
  link.href = options.href;
  const name = document.createElement("span");
  name.className = "watch-name";
  name.textContent = options.name;
  const meta = document.createElement("span");
  meta.className = options.isNew ? "watch-meta is-new" : "watch-meta";
  meta.textContent = options.meta;
  link.append(name, " ", meta);
  const remove = document.createElement("button");
  remove.type = "button";
  remove.className = "watch-remove";
  remove.textContent = "×";
  remove.title = "Nicht mehr beobachten";
  remove.setAttribute("aria-label", `${options.name} nicht mehr beobachten`);
  remove.addEventListener("click", options.onRemove);
  item.append(link, remove);
  return item;
}

export function initWatchPage(): void {
  const root = document.querySelector<HTMLElement>("[data-watch-page]");
  if (!root) return;
  const find = <T extends HTMLElement>(name: string) =>
    root.querySelector<T>(`[data-watch-${name}]`)!;
  const news = find("news");
  const newsList = find("news-list");
  const status = find("status");
  const read = find<HTMLButtonElement>("read");
  const more = find<HTMLButtonElement>("more");
  const topicList = find("topics");
  const paperList = find("papers");
  const suggestions = find("suggestions");
  const title = document.querySelector<HTMLElement>("[data-watch-title]")!;
  const storage = getBrowserStorage();
  if (!storage) {
    news.hidden = false;
    status.textContent = "Dieser Browser erlaubt hier kein Speichern.";
    return;
  }
  const baseUrl = root.dataset.baseUrl ?? "/";
  const labels = JSON.parse(root.dataset.labels ?? "{}") as SearchLabels;
  const asOf = root.dataset.asOf ? new Date(root.dataset.asOf) : new Date();
  let updates: WatchUpdates | undefined;
  let expanded = false;

  /** The removed row takes the focus with it; hand it to its neighbour. */
  const removeAt = (list: HTMLElement, index: number, remove: () => void) => {
    remove();
    const buttons = list.querySelectorAll<HTMLElement>(".watch-remove");
    (buttons[index] ?? buttons[index - 1] ?? title).focus();
  };

  const renderLists = () => {
    const searches = readSavedSearches(storage);
    const papers = readWatchedPapers(storage);
    topicList.replaceChildren(
      ...searches.map(({ state }, index) => {
        const count = updates?.topicCounts.get(savedSearchKey(state));
        return createRow({
          name: topicLabel(state, labels),
          href: buildTopicUrl(baseUrl, state, Boolean(count)),
          meta: count ? `${count} neu` : "",
          isNew: Boolean(count),
          onRemove: () =>
            removeAt(topicList, index, () =>
              writeSavedSearches(
                storage,
                removeSavedSearch(readSavedSearches(storage), state),
              ),
            ),
        });
      }),
    );
    paperList.replaceChildren(
      ...papers.map(({ reference, title: name, seen }, index) => {
        const update = updates?.items.find(
          (item) => item.reference === reference && !item.topic,
        );
        return createRow({
          name,
          href: buildPaperDetailUrl(baseUrl, reference),
          meta: update?.label ?? seen.status,
          isNew: Boolean(update),
          onRemove: () =>
            removeAt(paperList, index, () =>
              writeWatchedPapers(
                storage,
                removeWatchedPaper(readWatchedPapers(storage), reference),
              ),
            ),
        });
      }),
    );
    find("topics-empty").hidden = searches.length > 0;
    find("papers-empty").hidden = papers.length > 0;
    let offered = 0;
    for (const button of root.querySelectorAll<HTMLElement>(
      "[data-watch-suggestion]",
    )) {
      const watched = searches.some(({ state }) =>
        isSameSavedSearchQuery(state, button.dataset.watchSuggestion!),
      );
      button.closest("li")!.hidden = watched;
      if (!watched) offered++;
    }
    suggestions.hidden = !offered || searches.length >= MAX_SAVED_SEARCHES;
    news.hidden = !searches.length && !papers.length;
  };

  const renderNews = ({ items, incomplete }: WatchUpdates) => {
    const visible = expanded ? items : items.slice(0, VISIBLE_NEWS);
    newsList.replaceChildren(...createNewsItems(visible, baseUrl, labels));
    more.hidden = visible.length === items.length;
    read.hidden = !items.length;
    status.textContent = incomplete
      ? "Neues konnte nicht vollständig geladen werden."
      : items.length
        ? ""
        : "Nichts Neues.";
  };

  renderLists();
  status.textContent = "Neues wird geladen …";
  window.addEventListener(WATCH_CHANGED_EVENT, renderLists);
  onWatchUpdates((current) => {
    updates = current;
    renderNews(current);
    // The rows are rebuilt for their badges; keep the focus where it was.
    const controls = () => [
      ...root.querySelectorAll<HTMLElement>(".watch-list :is(a, button)"),
    ];
    const focused = controls().indexOf(document.activeElement as HTMLElement);
    renderLists();
    if (focused >= 0) controls()[focused]?.focus();
  });

  for (const button of root.querySelectorAll<HTMLElement>(
    "[data-watch-suggestion]",
  ))
    button.addEventListener("click", () => {
      writeSavedSearches(
        storage,
        upsertSavedSearch(
          readSavedSearches(storage),
          button.dataset.watchSuggestion!,
          new Date(),
          asOf,
        ),
      );
      topicList.querySelector("a")?.focus();
    });

  more.addEventListener("click", () => {
    expanded = true;
    if (updates) renderNews(updates);
    newsList.querySelectorAll<HTMLElement>("a")[VISIBLE_NEWS]?.focus();
  });

  read.addEventListener("click", () => {
    writeWatchedPapers(
      storage,
      markPapersSeen(readWatchedPapers(storage), updates?.states ?? {}),
    );
    writeSavedSearches(
      storage,
      readSavedSearches(storage).map((search) => ({
        ...search,
        lastViewedAt: asOf.toISOString(),
      })),
    );
    title.focus();
  });
}
