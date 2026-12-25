import {
  buildTopicUrl,
  getBrowserStorage,
  readSavedSearches,
  savedSearchKey,
  WATCH_CHANGED_EVENT,
} from "./saved-searches.ts";
import { topicLabel } from "./search-state.ts";
import { createNewsItems, type SearchLabels } from "./watch-news.ts";
import { onWatchUpdates, type WatchUpdates } from "./watch-updates.ts";

const VISIBLE_TOPICS = 6;
const VISIBLE_NEWS = 3;

/** The filter fields on the page already hold the names behind stored ids. */
function labelsFromFilters(): SearchLabels {
  return Object.fromEntries(
    ["faction", "committee"].map((field) => [
      field,
      Object.fromEntries(
        [
          ...document.querySelectorAll<HTMLOptionElement>(
            `#search-${field} option`,
          ),
        ].map(({ value, text }) => [value, text.trim()]),
      ),
    ]),
  );
}

/** Home page: own topics instead of the suggestions, and the latest news. */
export function initWatchHome(): void {
  const topics = document.querySelector<HTMLElement>("[data-topics]");
  const news = document.querySelector<HTMLElement>("[data-watch-news]");
  const newsList = news?.querySelector<HTMLElement>("[data-watch-news-list]");
  const storage = getBrowserStorage();
  if (!topics || !news || !newsList || !storage) return;
  const baseUrl =
    document.querySelector<HTMLElement>("[data-site-header]")?.dataset
      .baseUrl ?? "/";
  const labels = labelsFromFilters();
  const suggestions = [...topics.children];
  let updates: WatchUpdates | undefined;

  const topicItem = (label: string, href: string, count = "") => {
    const item = document.createElement("li");
    const link = document.createElement("a");
    link.href = href;
    link.append(label);
    if (count) {
      const badge = document.createElement("b");
      badge.textContent = count;
      const unit = document.createElement("span");
      unit.className = "visually-hidden";
      unit.textContent = " neu";
      badge.append(unit);
      link.append(badge);
    }
    item.append(link);
    return item;
  };

  const renderTopics = () => {
    const searches = readSavedSearches(storage);
    topics.setAttribute(
      "aria-label",
      searches.length ? "Beobachtete Themen" : "Themen",
    );
    const items = searches.slice(0, VISIBLE_TOPICS).map(({ state }) => {
      const count = updates?.topicCounts.get(savedSearchKey(state));
      return topicItem(
        topicLabel(state, labels),
        buildTopicUrl(baseUrl, state, Boolean(count)),
        count,
      );
    });
    if (searches.length > VISIBLE_TOPICS)
      items.push(topicItem("Alle Themen", `${baseUrl}beobachtet`));
    topics.replaceChildren(...(items.length ? items : suggestions));
    topics.style.visibility = "";
  };

  renderTopics();
  window.addEventListener(WATCH_CHANGED_EVENT, renderTopics);
  onWatchUpdates((current) => {
    updates = current;
    renderTopics();
    newsList.replaceChildren(
      ...createNewsItems(current.items.slice(0, VISIBLE_NEWS), baseUrl, labels),
    );
    news.hidden = !current.items.length;
  });
}
