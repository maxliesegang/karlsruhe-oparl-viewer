import { topicLabel } from "./search-state.ts";
import { buildPaperDetailUrl } from "./utils.ts";
import type { WatchUpdate } from "./watch-updates.ts";

export type SearchLabels = Record<string, Record<string, string>>;

/** Rows for `WatchNews.astro`: the title, then what happened and which topic
 * reported it. */
export function createNewsItems(
  items: readonly WatchUpdate[],
  baseUrl: string,
  labels: SearchLabels,
): HTMLLIElement[] {
  return items.map(({ reference, title, label, tone, topic }) => {
    const item = document.createElement("li");
    const link = document.createElement("a");
    link.href = buildPaperDetailUrl(baseUrl, reference);
    const name = document.createElement("span");
    name.className = "watch-news-title";
    name.textContent = title;
    const meta = document.createElement("span");
    meta.className = "watch-news-meta";
    const change = document.createElement("strong");
    if (tone) change.className = `tone-${tone}`;
    change.textContent = label;
    meta.append(change);
    if (topic) meta.append(` · ${topicLabel(topic, labels)}`);
    link.append(name, meta);
    item.append(link);
    return item;
  });
}
