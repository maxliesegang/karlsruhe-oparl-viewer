import test from "node:test";
import assert from "node:assert/strict";
import {
  describeUnits,
  filterPlaces,
  findAreas,
  findPeriod,
  periodStart,
  unitIds,
} from "../src/shared/places.ts";

const row = {
  name: "Wege zur Schule",
  ref: "2026/0101",
  date: "2026-03-01",
  id: "1",
  districts: ["Weststadt"],
  places: ["a", "b"],
};
const unit = {
  form: "area",
  targets: [],
  locators: [],
  boundaries: ["a", "c"],
  endpoints: [],
};
const data = {
  places: {
    a: { kind: "street", name: "Kaiserstraße" },
    b: { kind: "school", name: "Rüppurrer Schule" },
    c: { kind: "street", name: "Gartenstraße" },
  },
  papers: [
    row,
    {
      ...row,
      ref: "2024/0150",
      date: "2024-01-03",
      name: "Umbau",
      id: "2",
      places: ["a"],
      districts: [],
    },
    {
      ...row,
      ref: "2026/0112",
      id: "3",
      name: "Planung am Park",
      places: [],
      units: [unit],
    },
  ],
};
const search = (query, since) =>
  filterPlaces(data, new URLSearchParams(query), since);

test("An Ortseinträge werden ausschließlich direkt betroffene Vorlagen angehängt", () => {
  assert.deepEqual(
    search("").map((r) => r.id),
    ["a", "b"],
  );
  assert.deepEqual(
    search("q=Kaiserstr.")[0].papers.map((p) => p.id),
    ["1", "2"],
  );
  assert.deepEqual(
    search("q=RUEPPURR").map((r) => r.id),
    ["b"],
  );
  assert.equal(search("q=2026%2F0101").length, 2);
});
test("Stadtteil, Ortstyp und Zeitraum beschränken auch die Zählung", () => {
  const rows = search("art=street&stadtteil=Weststadt", "2025-12-26");
  assert.equal(rows.length, 1);
  assert.equal(rows[0].papers.length, 1);
  assert.equal(search("art=street", "2024-01-03")[0].papers.length, 2);
  assert.equal(search("art=street", "2024-01-04")[0].papers.length, 1);
  assert.equal(search("", "2026-03-02").length, 0);
  assert.equal(search("sort=anzahl")[0].id, "a");
});
test("Gebietsgrenzen ergeben keine betroffenen Straßen", () => {
  assert.deepEqual(unitIds(unit), ["a", "c"]);
  assert.deepEqual(
    findAreas(data, new URLSearchParams("q=Park")).map((p) => p.id),
    ["3"],
  );
  assert.equal(
    findAreas(data, new URLSearchParams("q=Park"), "2026-03-02").length,
    0,
  );
  assert.equal(search("q=Planung").length, 0);
});
test("Einzelne Standorte werden zusammengefasst, andere Angaben bleiben getrennt", () => {
  const site = (...targets) => ({
    ...unit,
    form: "site",
    boundaries: [],
    targets,
  });
  const plain = describeUnits([site("a"), site("b"), site("a")]);
  assert.deepEqual(
    plain.map((g) => [g.title, g.unit.targets]),
    [["", ["a", "b"]]],
  );
  const mixed = describeUnits([site("a"), site("b", "c"), unit, { ...unit }]);
  assert.deepEqual(
    mixed.map((g) => g.title),
    ["Einzelne Orte", "Standort", "Gebiet 1", "Gebiet 2"],
  );
});
test("Der Zeitraum endet heute, ohne gültige Angabe gelten zwölf Monate", () => {
  assert.equal(findPeriod(null).years, 1);
  assert.equal(findPeriod("2019").years, 1);
  assert.equal(findPeriod("5-jahre").years, 5);
  assert.equal(periodStart(1, "2026-12-26"), "2025-12-26");
  assert.equal(periodStart(5, "2028-02-29"), "2023-02-29");
  assert.equal(periodStart(0, "2026-12-26"), "");
});
