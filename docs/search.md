# Search and watching

The home, district and faction pages share one search panel. Pagefind runs in the
browser on an index created during the build.

| File in `src/shared/`        | Purpose                                       |
| ---------------------------- | --------------------------------------------- |
| `search-state.ts`            | Text, filters and sort; reads and writes URLs |
| `search-index.ts`            | Filter values and the first results           |
| `pagefind-client.ts`         | Runs searches and finds changes               |
| `search-synonyms.ts`         | Synonym list                                  |
| `search-ranking.ts`          | Merges synonym results, weighs in recency     |
| `search-presentation.ts`     | Text on result cards                          |
| `search-panel-controller.ts` | Panel behaviour                               |
| `watch-updates.ts`           | News for watched topics and papers            |

## State and URLs

- Parameters: `q`, `district`, `faction`, `committee`, `type`, `from`, `to`, `sort`.
- `from` and `to` are inclusive and refer to the paper's `date`. The old `year`
  parameter becomes a range. Papers without a valid date never match a range.
- District and faction pages fix their filter through the path. It is not repeated
  in the URL or counted as an active filter, but it is included in watched topics.
- The default sort is relevance with search text and latest change without it.
- Committees use a short key such as `gr-32130`. Full OParl IDs still work.

## Index

- Pagefind has no date ranges. The client collects the matching days from the
  `day` filter and searches for any of them.
- `changed` is a paper's position in `comparePapersForList`, which handles the bulk
  import.
- A committee filter matches only consultations on a public agenda.
- A search for an exact reference, with `/` or `-`, returns that paper.
- The first 20 results are prerendered in the same order. Without a search in the
  URL, the index loads only when a visitor uses the panel or has watched topics.
- Pass on Pagefind's own result objects, not copies. Once the original is
  garbage-collected, `data()` can return `null`.
- Pagefind can miss longer words stored in another part of the index.
  `preloadLongerWords` works around this until
  [Pagefind #1358](https://github.com/Pagefind/pagefind/pull/1358) is released.

## Ranking

Relevance is Pagefind's score, raised by up to 60% for newer papers. Whole words in
the synonym list start up to four extra searches, whose scores count 80%.

Before changing synonyms, weights or ranking, compare the results with the baseline.
This needs a full build but no rebuild for changes to browser code:

```bash
npm run eval:search -- --baseline scripts/search-eval-baseline.json
```

The command fails if an average drops. After an intended improvement, commit the new
baseline, written with `--save scripts/search-eval-baseline.json`. The 43 test queries
are in `scripts/search-judgments.json`. With so few, small differences mean little.

Earlier decisions, tested in November 2026:

- **Pagefind stays.** Other browser search libraries load the whole index, and
  Meilisearch or Typesense need a server.
- **Default ranking options stay.** `termSimilarity: 3` helped some queries but
  ranked compounds lower, such as "Stellplatzsatzung" for "Parkplatz Satzung".
- **No synonyms as hidden page text.** They would appear in excerpts and enlarge the
  index. Rejected synonyms are listed in `search-synonyms.ts`.
- **Still open:** words split differently, such as "Schulsanierung" and "Sanierung
  der Grundschule". Indexing the parts of compounds as low-weight meta could help.

## Result cards

- The excerpt appears only if it contains a match. Otherwise the card shows the start
  of the AI summary with a "KI" label.
- The lead office appears only on types where it is effectively the author, not on
  motions or enquiries.
- A suffix such as `2022/0883/1` is labelled "Folgevorlage". It does not say what
  type of paper it is.
- Long district lists show only a count, because their order has no meaning.

## Watching

Visitors can watch a topic (a search with its filters) or a single paper. Both are
stored in the browser, and news appears on the next visit.

- **Topics** count new papers, real changes and recorded results since the last visit.
  The checkpoint is the newest change in the build, not the current time. Otherwise
  changes published later would be missed. The sort order is not part of a topic.
- **Papers** are compared with `/vorlagen-stand/<year>.json` by change date, status and
  scheduled meeting, because the city often records a result without updating
  `modified`. The statuses "Beraten" and "Veröffentlicht" are not news.
- Opening a paper marks its changes as seen, for topics too.
- Counts stop at `9+`, and results are cached for ten minutes per tab.
- The storage key is still `gemeinderatsradar.saved-searches`, from the feature's
  earlier name. Renaming it would delete visitors' topics.
