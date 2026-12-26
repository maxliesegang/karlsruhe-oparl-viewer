# Data and logic

The build reads a checkout of the data repository through `data-source.ts`;
`data.ts` caches and combines the records. The build has no network fallback.
Add new files as loaders there instead of reading them directly.

For a new field, update the type in `types/`, then the loader in `data.ts`, then the
component.

## Data files

Paths are relative to `syndication-data/docs`. The first group can be a single
`<name>.json` array or a directory of JSON files. The single file wins.

| File                                                                 | If missing or invalid                            |
| -------------------------------------------------------------------- | ------------------------------------------------ |
| `papers`, `meetings`, `organizations`, `file-contents`, `feed-index` | Build fails                                      |
| `paper-stadtteile.json`                                              | Build fails                                      |
| `file-contents/<id>.txt`                                             | Missing: warning, file has no text               |
| `paper-submitters.json`                                              | Missing: no factions. Other version: build fails |
| `paper-votes.json`                                                   | No votes                                         |
| `paper-orte.json`, `orte.geojson`                                    | No places; both files are needed                 |
| `paper-relations.json`                                               | Only the links from OParl                        |
| `paper-similar.json`                                                 | Missing: no suggestions                          |
| `summaries/papers/`, `digests/meetings/`                             | Missing: no generated text                       |

Submitters, votes, places and relations have a version number in the code. A new
version of the file needs a code change. Skipped votes, places and relations
appear as warnings in the build log.

The browser also loads `file-contents/<id>.txt` and `digests/meetings/` from the
published mirror. Their paths must match the ones used in the build.

## Quirks

- **Bulk import:** most papers have `modified` set to `BULK_MODIFIED_DATE`, which is
  not a real change. Sorting and grouping by change must fall back to `date`, as
  `getPaperYear()` and `paper-grouping.ts` do. Keep the two consistent.
- **Related papers:** Karlsruhe uses OParl's fields the other way round.
  `subordinatedPaper` is the original paper of an amendment.
- **IDs:** numeric paper IDs repeat across types (`vo/1`, `ag/1`). Use the full `id`
  to match summaries.
- **Districts:** `primary` and `mentioned` are combined, so a district may only be
  mentioned in passing. The published district list keeps pages for districts
  without papers.
- **Votes:** `total` includes the mayor, `groups` does not. Show all groups,
  including those hidden in the faction filter, or the numbers do not add up.
- **Places:** only `targets` are affected by a paper. Boundaries, endpoints and
  locators are for orientation.

## Base map

`/orte` draws `public/stadtplan.json` and uses no external tiles. To update it:

```bash
curl -fsSG --compressed -A 'karlsruhe-oparl-viewer/places-map' \
  --data-urlencode data@scripts/karlsruhe-map.overpass \
  https://overpass-api.de/api/interpreter -o /tmp/karlsruhe-map.json
node scripts/build-places-map.mjs /tmp/karlsruhe-map.json
```
