import assert from "node:assert/strict";
import test from "node:test";
import {
  groupRelatedPapers,
  oparlRelations,
} from "../src/shared/paper-relations.ts";

const paper = (recordId, reference, extra = {}) => ({
  id: `https://example.test/papers/${recordId}`,
  reference,
  routeReference: reference.replaceAll("/", "-"),
  ...extra,
});
const inventory = (...papers) =>
  new Map(papers.map((entry) => [entry.id.split("/").at(-1), entry]));
const summary = (groups) =>
  groups.map(({ key, papers }) => [key, papers.map((p) => p.reference)]);

const original = paper("1", "2021/0167");
const amendment = paper("2", "2021/0167/1");

test("an amendment points to its original and back, despite OParl's names", () => {
  const all = inventory(original, amendment);
  assert.deepEqual(
    summary(groupRelatedPapers(amendment, { 1: ["subordinated"] }, all)),
    [["origin", ["2021/0167"]]],
  );
  assert.deepEqual(
    summary(groupRelatedPapers(original, { 2: ["superordinated"] }, all)),
    [["amendments", ["2021/0167/1"]]],
  );
});

test("a shared reference base gives the same direction without OParl links", () => {
  const all = inventory(original, amendment);
  assert.equal(
    groupRelatedPapers(amendment, { 1: ["reference-family"] }, all)[0].key,
    "origin",
  );
  assert.equal(
    groupRelatedPapers(original, { 2: ["reference-family"] }, all)[0].key,
    "amendments",
  );
});

test("each paper appears once, under its strongest reason, in reading order", () => {
  const all = inventory(
    amendment,
    paper("3", "2019/0001", { date: "2019-01-01" }),
    paper("4", "2020/0001", { date: "2020-01-01" }),
    paper("5", "2022/0001"),
    paper("6", "2023/0001"),
  );
  assert.deepEqual(
    summary(
      groupRelatedPapers(
        original,
        {
          6: ["same-title"],
          5: ["cited-by", "same-title"],
          3: ["cites"],
          4: ["cites"],
          2: ["cited-by", "reference-family", "superordinated"],
        },
        all,
      ),
    ),
    [
      ["amendments", ["2021/0167/1"]],
      ["cites", ["2020/0001", "2019/0001"]],
      ["cited-by", ["2022/0001"]],
      ["same-title", ["2023/0001"]],
    ],
  );
});

test("missing papers, colliding pages and unknown reasons leave no entry", () => {
  const all = inventory(
    paper("7", "2021/0167"),
    paper("8", "2020/0008"),
    paper("9", "2020/0009"),
  );
  assert.deepEqual(
    groupRelatedPapers(
      original,
      { 7: ["cites"], 8: ["something-new"], 99: ["cites"] },
      all,
    ),
    [],
  );
});

test("OParl's own links stand in when there is no relation index", () => {
  assert.deepEqual(
    oparlRelations({
      ...original,
      superordinatedPaper: [amendment.id],
      subordinatedPaper: null,
    }),
    { 2: ["superordinated"] },
  );
});
