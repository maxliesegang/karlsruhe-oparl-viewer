import test from "node:test";
import assert from "node:assert/strict";
import {
  buildPaperState,
  describePaperChange,
  latestPaperChange,
  paperStateShard,
} from "../src/shared/paper-state.ts";
import {
  addSeenChange,
  markPapersSeen,
  readWatchedPapers,
} from "../src/shared/watched-papers.ts";
import { mergeWatchUpdates } from "../src/shared/watch-updates.ts";
import {
  readSavedSearches,
  savedSearchKey,
  upsertSavedSearch,
} from "../src/shared/saved-searches.ts";
import { parseSearchState, topicLabel } from "../src/shared/search-state.ts";

const search = (values) => parseSearchState(new URLSearchParams(values));
const seen = {
  changed: "2026-10-01T10:00:00.000Z",
  status: "Zur Beratung vorgesehen",
  meeting: "2026-10-13T18:00:00+02:00",
};
const paperState = (values) => ({ ...seen, ...values });

test("a decision is news even when the paper's own date did not move", () => {
  assert.deepEqual(
    describePaperChange(
      seen,
      paperState({ status: "Beschlossen", meeting: "" }),
    ),
    { label: "Beschlossen", tone: "approved" },
  );
});

test("a new meeting date is news, a date merely passing is not", () => {
  assert.equal(
    describePaperChange(
      seen,
      paperState({ meeting: "2026-11-10T18:00:00+01:00" }),
    ).label,
    "Beratung am 10.11.2026",
  );
  assert.equal(
    describePaperChange(seen, paperState({ status: "Beraten", meeting: "" })),
    undefined,
  );
  assert.equal(describePaperChange(seen, seen), undefined);
});

test("only a newer modification counts, and the bulk import never does", () => {
  assert.equal(
    describePaperChange(
      seen,
      paperState({ changed: "2026-10-02T00:00:00.000Z" }),
    ).label,
    "Aktualisiert",
  );
  assert.equal(
    describePaperChange(
      seen,
      paperState({ changed: "2026-09-01T00:00:00.000Z" }),
    ),
    undefined,
  );
  assert.equal(
    latestPaperChange("2020-01-01T00:00:00Z", "2025-03-03T14:00:00+01:00"),
    "2020-01-01T00:00:00.000Z",
  );
  assert.equal(latestPaperChange(undefined, undefined), "");
});

test("published states carry a meeting only while one is scheduled", () => {
  const paper = { created: "2026-01-01T00:00:00Z", modified: "" };
  const consultation = (start, result = "") => ({
    consultation: { role: "Entscheidung" },
    meeting: { start },
    agendaItem: { result, modified: "2026-10-14T07:00:00Z" },
  });
  assert.deepEqual(
    buildPaperState(paper, [consultation("2999-10-13T18:00:00+02:00")]),
    {
      changed: "2026-01-01T00:00:00.000Z",
      status: "Zur Beratung vorgesehen",
      meeting: "2999-10-13T18:00:00+02:00",
    },
  );
  // A recorded result dates the change although the paper itself is older.
  assert.deepEqual(
    buildPaperState(paper, [
      consultation("2026-10-13T18:00:00+02:00", "zugestimmt"),
    ]),
    {
      changed: "2026-10-14T07:00:00.000Z",
      status: "Beschlossen",
      meeting: "",
    },
  );
  assert.equal(paperStateShard("2026-0447-1"), "2026");
  assert.equal(paperStateShard("16057"), "sonstige");
});

test("damaged storage yields usable entries only", () => {
  const storage = (value) => ({ getItem: () => value });
  assert.deepEqual(readWatchedPapers(storage("{oops")), []);
  assert.deepEqual(readWatchedPapers(storage(null)), []);
  assert.deepEqual(
    readWatchedPapers(
      storage(
        JSON.stringify([null, 3, { reference: "a" }, { reference: "a" }]),
      ),
    ),
    [
      {
        reference: "a",
        title: "a",
        seen: { changed: "", status: "", meeting: "" },
      },
    ],
  );
});

test("news lists a paper once, its own entry before the topic's", () => {
  const [kita, bike] = ["Kita", "Rad"].map(
    (q) => upsertSavedSearch([], q, new Date("2026-10-01"))[0],
  );
  const change = (reference, at, kind = "new") => ({
    kind,
    at,
    meta: {
      title: reference,
      "paper-reference": reference,
      "paper-status": "Abgelehnt",
    },
  });
  const result = mergeWatchUpdates(
    [{ reference: "2026-1", title: "Eins", seen }],
    { "2026-1": paperState({ status: "Beschlossen", meeting: "" }) },
    [
      {
        search: kita,
        changes: [
          change("2026/1", "2026-10-05T00:00:00.000Z"),
          change("2026/2", "2026-10-06T00:00:00.000Z"),
          change("2026/3", "2026-10-07T00:00:00.000Z", "updated"),
          change("2026/4", "2026-10-04T00:00:00.000Z", "decided"),
        ],
      },
      {
        search: bike,
        changes: [change("2026/2", "2026-10-06T00:00:00.000Z")],
      },
    ],
    { "2026-3": "2026-10-07T00:00:00.000Z" },
  );
  assert.deepEqual(
    result.items.map(({ reference, label }) => [reference, label]),
    [
      ["2026-1", "Beschlossen"],
      ["2026-2", "Neu"],
      ["2026-4", "Abgelehnt"],
    ],
  );
  assert.equal(result.count, "3");
  assert.equal(result.topicCounts.get(savedSearchKey("kita")), "3");
  assert.equal(result.topicCounts.get(savedSearchKey("Rad")), "1");
});

test("opened papers are remembered only while a topic could report them", () => {
  const old = { "2026-1": "2026-10-01T00:00:00.000Z" };
  const checkpoints = ["2026-10-09T00:00:00.000Z", "2026-10-05T00:00:00.000Z"];
  assert.deepEqual(
    addSeenChange(old, "2026-2", "2026-10-06T00:00:00.000Z", checkpoints),
    { "2026-2": "2026-10-06T00:00:00.000Z" },
  );
  assert.deepEqual(addSeenChange(old, "2026-2", "2026-10-06", []), {});
});

test("marking as read keeps papers whose state could not be loaded", () => {
  const papers = ["a", "b"].map((reference) => ({
    reference,
    title: reference,
    seen,
  }));
  const next = paperState({ status: "Beschlossen" });
  assert.deepEqual(
    markPapersSeen(papers, { a: next }).map((paper) => paper.seen),
    [next, seen],
  );
});

test("sorting does not make a different topic, and checkpoints follow the data", () => {
  const asOf = new Date("2026-10-01T04:00:00Z");
  const now = new Date("2026-10-01T12:00:00Z");
  const saved = upsertSavedSearch([], search({ q: "Kita" }), now, asOf);
  assert.equal(saved[0].lastViewedAt, asOf.toISOString());
  assert.equal(
    upsertSavedSearch(saved, search({ q: "kita", sort: "date" })).length,
    1,
  );
  assert.deepEqual(upsertSavedSearch([], search({ sort: "date" })), []);
  assert.equal(
    readSavedSearches({ getItem: () => JSON.stringify(saved) }).length,
    1,
  );
  assert.equal(
    topicLabel(search({ q: "Kita", district: "Durlach", faction: "7" }), {
      faction: { "": "Alle", 7: "SPD" },
      committee: { "": "Alle" },
    }),
    "Kita · Durlach · SPD",
  );
});
