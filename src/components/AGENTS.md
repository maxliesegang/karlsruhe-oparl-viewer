# Components

Contracts between markup, browser scripts and the search index. Breaking one
usually causes no build error.

## Pagefind attributes

- `PaperHeader` and `PaperFacts` set the `data-pagefind-meta` fields that result
  cards read, as well as the `date` and `modified` sort keys. The filters and the
  `changed` sort key are in `pages/vorlagen/[reference].astro`.
- If the page shows a value, put the meta attribute on that element. Otherwise use
  `name:value` on an empty element, which adds no page text.
- Pagefind also searches meta values. Do not add the summary as meta; it would
  count twice in the ranking.
- Weights: summary and key points 2, attachment names 1.5, PDF text 0.75.
- `SearchResultCard.astro` and `card()` in `search-panel-controller.ts` render the
  same card. Change both.

## Extracted PDF text

`AuxiliaryFiles` renders the full text for indexing. The `pagefind-lean`
integration then empties the element, and `file-text-loader.ts` loads the text
again when a reader opens it:

```text
<details data-file-text-details>
  <p class="file-text" data-file-text data-file-id="10003" data-pagefind-weight="0.75">…</p>
</details>
```

- The integration looks for `<p class="file-text"` and the exact attribute
  `data-file-text`. Do not rename them, and keep the paragraph on one line.
- Omit `data-file-id` if a file has no text.
- `astro dev` keeps the text in the page and loads nothing.
- The full-screen reader opens from the URL hash `#text-<fileId>` and takes its
  text from `readFileText()`. Do not add a second way to load it.
- Links to key point sources pass a file and a quote to `showFilePassage()`, which
  marks the quote in the text. A link to a PDF page appears only if the page is
  known.

## Meeting previews

`MeetingDigest` renders a hidden, empty section. `meeting-digest-loader.ts` loads
the text in the browser, because previews are written seven days and one day before
a meeting, often between two deployments. Most meetings have none, and then the
section must stay hidden.

`data-meeting-digest-leads` lists which previews to try, best first. Past meetings
list only previews that existed at build time, which avoids needless 404s.

## Paper history

`PaperHistory` loads commits of the data repository from GitHub when opened.

- Dates show when the archive captured a change, not when the city made it. The
  oldest commit is not the first publication.
- Differences between PDF texts can come from a changed text extraction.
- Keep the source links and retry buttons. GitHub limits anonymous requests.

## Related papers

- `RelatedPapers` groups papers by reason. "Gleicher Titel" is only a hint and
  carries a note.
- Similar papers are collapsed, keep the order of the data file and are labelled
  as selected automatically.
- The card is excluded from Pagefind, so other papers' titles do not match.

## Meeting filters

Upcoming meetings and the archive show different filters, set by
`data-meeting-filters` (`upcoming` or `archive`). A new filter needs an ID in
`meeting-filter-definitions.ts`, a value in `buildMeetingFilterModel`, an attribute
in `MeetingList` and a check in `matchesItem`.

## Browser code

- Insert fetched data with `textContent`, never as HTML.
- An element with its own `display` style also needs a `[hidden]` rule, or it stays
  visible when hidden.
- Link factions only if they have a `factionId`. Those in `HIDDEN_SUBMITTER_IDS`
  have no page.
