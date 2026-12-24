/**
 * Loads the production Pagefind bundle from `dist/` into Node, so scripts can
 * search the real WASM index without a browser or a server.
 *
 * Pagefind fetches its chunks with `fetch()`, which Node cannot do for `file:`
 * URLs, so those are served from disk. `getPagefindFreshnessStats(base, …)`
 * imports the same `file:` module URL and therefore shares this instance.
 */
import { access, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

let fetchServesFiles = false;
function serveFilesThroughFetch() {
  if (fetchServesFiles) return;
  fetchServesFiles = true;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, options) =>
    String(url).startsWith("file:")
      ? new Response(await readFile(new URL(url)))
      : originalFetch(url, options);
}

let instances = 0;

/**
 * `fresh` returns a separate instance with no index chunks loaded, like a
 * visitor's first search. Pagefind keeps loaded chunks, so on a shared
 * instance earlier searches change what later ones find.
 */
export async function loadNodePagefind(
  root = process.cwd(),
  { fresh = false } = {},
) {
  const entry = resolve(root, "dist/pagefind/pagefind.js");
  try {
    await access(entry);
  } catch {
    throw new Error(
      `No Pagefind bundle at ${entry}. Run \`npm run build:quiet\` first.`,
    );
  }

  serveFilesThroughFetch();
  const pagefind = await import(
    pathToFileURL(entry).href + (fresh ? `?instance=${++instances}` : "")
  );
  const base = pathToFileURL(resolve(root, "dist") + "/").href;
  await pagefind.options({
    bundlePath: `${base}pagefind/`,
    baseUrl: "/karlsruhe-oparl-viewer/",
  });
  await pagefind.init("de");
  return { pagefind, base };
}
