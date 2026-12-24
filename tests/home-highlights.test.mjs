import assert from "node:assert/strict";
import test from "node:test";
import {
  selectLatestDecisions,
  selectUpcomingPapers,
} from "../src/shared/home-highlights.ts";

const NOW = Date.parse("2026-11-01T12:00:00Z");
const COUNCIL = "gr/1";

const meeting = (id, start, organization = COUNCIL) => ({
  id,
  start,
  end: start,
  organization: [organization],
});
const entry = (id, at, number, result, extra = {}) => ({
  paper: { id, reference: id, name: id },
  consultations: [
    {
      consultation: { role: "Entscheidung" },
      meeting: at,
      agendaItem: { number, result, ...extra },
    },
  ],
});
const ids = (items) => items.map(({ paper }) => paper.id);

test("decisions come from the council's last sitting, contested first", () => {
  const older = meeting("m1", "2026-09-20T15:00:00Z");
  const latest = meeting("m2", "2026-10-20T15:00:00Z");
  const committee = meeting("m3", "2026-10-25T15:00:00Z", "a/2");
  const entries = [
    entry("old", older, "1", "mehrheitlich abgelehnt"),
    entry("ten", latest, "10", "einstimmig beschlossen"),
    entry("two", latest, "2", "einstimmig beschlossen"),
    entry("contested", latest, "12", "mehrheitlich beschlossen"),
    entry("noted", latest, "3", "Kenntnisnahme"),
    entry("private", latest, "4", "einstimmig beschlossen", { public: false }),
    entry("committee", committee, "1", "einstimmig beschlossen"),
  ];
  assert.deepEqual(ids(selectLatestDecisions(entries, COUNCIL, 9, NOW)), [
    "contested",
    "two",
    "ten",
  ]);
  assert.equal(selectLatestDecisions(entries, COUNCIL, 1, NOW).length, 1);
  assert.deepEqual(selectLatestDecisions([], COUNCIL, 4, NOW), []);
});

test("upcoming papers are soonest first and spread over meetings", () => {
  const next = meeting("m1", "2026-11-05T15:00:00Z");
  const later = meeting("m2", "2026-11-12T15:00:00Z");
  const entries = [
    entry("past", meeting("m0", "2026-10-01T15:00:00Z"), "1", null),
    entry("d", later, "1", null),
    entry("c", next, "3", null),
    entry("b", next, "2", null),
    entry("a", next, "1", null),
  ];
  assert.deepEqual(ids(selectUpcomingPapers(entries, 4, 2, NOW)), [
    "a",
    "b",
    "d",
  ]);
});

test("an amendment gives way to the paper it amends", () => {
  const at = meeting("m1", "2026-10-20T15:00:00Z");
  const entries = [
    entry("2026/0884", at, "1", "mehrheitlich beschlossen"),
    entry("2026/0884/1", at, "1.1", "mehrheitlich abgelehnt"),
    entry("2026/0900/2", at, "2", "einstimmig beschlossen"),
  ];
  assert.deepEqual(ids(selectLatestDecisions(entries, COUNCIL, 9, NOW)), [
    "2026/0884",
    "2026/0900/2",
  ]);
});
