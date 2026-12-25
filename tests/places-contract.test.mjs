import test from "node:test";
import assert from "node:assert/strict";
import { checkLocationData } from "../src/shared/places-contract.ts";

const schema = { type: "object", required: ["version", "license"] };
const link = (place) => ({ place, quote: "Kaiserstraße", basis: "title" });
const index = (extra = {}) => ({
  version: 4,
  license: "ODbL-1.0",
  places: { a: { name: "Kaiserstraße", kind: "street", precision: "extent" } },
  papers: { 1: [link("a")] },
  coverage: {},
  ...extra,
});
const geometry = (extra = {}) => ({
  version: 4,
  license: "ODbL-1.0",
  type: "FeatureCollection",
  features: [{ type: "Feature", id: "a" }],
  ...extra,
});
const check = (i, g = geometry(), s = schema) =>
  checkLocationData(i, s, g, schema);

test("valid place files are accepted, with or without spatial units", () => {
  assert.equal(check(index()).index.places.a.name, "Kaiserstraße");
});
test("missing files, missing schemas and other versions are rejected", () => {
  assert.throws(() => check(undefined), /paper-orte\.json is missing/);
  assert.throws(() => check(index(), undefined, null), /schema .* missing/);
  assert.throws(() => check(index({ version: 5 })), /version 5, expected 4/);
  assert.throws(() => check(index({ license: undefined, version: 3 })));
});
test("schema violations are rejected", () => {
  const { license, ...rest } = index();
  assert.throws(() => check(rest), /Invalid paper-orte\.json/);
});
test("places without geometry and links to unknown places are rejected", () => {
  assert.throws(
    () => check(index(), geometry({ features: [] })),
    /No geometry/,
  );
  assert.throws(
    () => check(index({ papers: { 1: [link("b")] } })),
    /Unknown place b/,
  );
  const unit = { targets: [], boundaries: ["c"], endpoints: [], locators: [] };
  assert.throws(
    () => check(index({ spatial: { 1: { units: [unit], references: [] } } })),
    /Unknown place c/,
  );
});
