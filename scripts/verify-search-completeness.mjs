/**
 * Checks that a search word finds every paper its longer forms find: "Klima"
 * must return all "Klimaschutz" papers. Pagefind can miss some when they sit
 * in an index chunk it did not load (see `preloadLongerWords` in
 * `src/shared/pagefind-client.ts`).
 *
 * Needs an existing `dist/` index. The rule holds for any data, so there are
 * no judgments to maintain. Every search uses a fresh Pagefind instance,
 * because chunks loaded by an earlier search would hide the problem.
 */
import { loadNodePagefind } from "./lib/pagefind-node.mjs";
import { searchPapers } from "../src/shared/pagefind-client.ts";
import { expandQuery } from "../src/shared/search-synonyms.ts";
import { parseSearchState } from "../src/shared/search-state.ts";

// Longer words must not have synonyms, which add papers the word cannot match.
const WORDS = {
  Klima: ["Klimaschutz", "Klimaanpassung"],
  Müll: ["Mülltonne", "Mülldeponie", "Müllgebühren"],
  Abfall: ["Abfallwirtschaft", "Abfallsammelfahrzeuge"],
  Verkehr: ["Verkehrsberuhigung", "Verkehrssicherheit", "Verkehrswende"],
  Haushalt: ["Haushaltsplan", "Haushaltssatzung"],
  Rad: ["Radverkehr", "Radfahrer"],
  Schul: ["Schule", "Schulhof"],
  Straßen: ["Straßenbahn", "Straßenbeleuchtung"],
  Stellplatz: ["Stellplatznachweis", "Stellplatzsatzung"],
  Bau: ["Bauantrag", "Bauvoranfrage"],
};

async function search(q) {
  const { pagefind } = await loadNodePagefind(process.cwd(), { fresh: true });
  const state = parseSearchState(new URLSearchParams({ q }));
  const results = await searchPapers(pagefind, state);
  await pagefind.destroy();
  return new Set(results.map(({ id }) => id));
}

let failed = false;
for (const longer of Object.values(WORDS).flat())
  if (expandQuery(longer).length)
    throw new Error(`${longer} has synonyms, pick another word`);
for (const [word, longerWords] of Object.entries(WORDS)) {
  const found = await search(word);
  if (!found.size) {
    failed = true;
    console.error(`FAIL ${word}: no results`);
  }
  for (const longer of longerWords) {
    const expected = await search(longer);
    const missing = [...expected].filter((id) => !found.has(id)).length;
    if (missing) failed = true;
    console[missing ? "error" : "log"](
      `${missing ? "FAIL" : "ok  "} ${word} (${found.size}) ⊇ ${longer} (${expected.size})` +
        (missing ? `: ${missing} papers missing` : ""),
    );
  }
}
if (failed) process.exitCode = 1;
