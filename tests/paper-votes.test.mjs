import assert from "node:assert/strict";
import test from "node:test";
import {
  buildPaperVotes,
  checkPaperVoteIndex,
  formatVoteSubject,
} from "../src/shared/paper-votes.ts";

const file = (id, name) => ({
  id: `https://example.test/oparl/files/${id}`,
  name,
  accessUrl: `https://example.test/${id}.pdf`,
});
const index = {
  version: 1,
  groups: { gruene: "GRÜNE", volt: "Volt", cdu: "CDU" },
  votes: {
    1: {
      total: { ja: 5, nein: 2 },
      mayor: "nein",
      groups: { volt: { nein: 1 }, gruene: { ja: 3 }, cdu: { ja: 2 } },
    },
    2: { total: { ja: 48 }, mayor: "ja" },
  },
};

test("file names are reduced to what was voted on", () => {
  const cases = {
    "Abstimmungsergebnis GR_ TOP 8": "TOP 8",
    "Abstimmunsergebnis TOP 7.2 Ziffer 3": "TOP 7.2 Ziffer 3",
    "TOP 5 Abstimmung": "TOP 5",
    "Top 23 Abstimmungsergebnis": "Top 23",
    "Abstimmungsergebnis_18.1 Änderungsantrag SPD": "18.1 Änderungsantrag SPD",
    Abstimmungsergebnis: "",
  };
  for (const [name, subject] of Object.entries(cases)) {
    assert.equal(formatVoteSubject(name), subject);
  }
});

test("groups come largest first with the mayor last", () => {
  const [vote] = buildPaperVotes(
    [file(1, "Abstimmungsergebnis TOP 8"), file(9, "Vorlage")],
    index,
  );
  assert.deepEqual(
    vote.rows.map(({ name }) => name),
    ["GRÜNE", "CDU", "Volt", "OB"],
  );
  assert.deepEqual(vote.rows.at(-1).counts, { nein: 1 });
});

test("a vote without readable groups keeps its totals and has no rows", () => {
  const [vote] = buildPaperVotes([file(2, "Abstimmungsergebnis")], index);
  assert.deepEqual(vote.total, { ja: 48 });
  assert.deepEqual(vote.rows, []);
});

test("only an index of the known version and shape is accepted", () => {
  assert.equal(checkPaperVoteIndex(index), index);
  // Added fields are compatible.
  assert.ok(checkPaperVoteIndex({ ...index, readerVersion: 2 }));
  assert.throws(
    () => checkPaperVoteIndex({ ...index, version: 2 }),
    /version 2, expected 1/,
  );
  assert.throws(() => checkPaperVoteIndex({ version: 1, votes: {} }), /lacks/);
  assert.throws(
    () => checkPaperVoteIndex({ ...index, votes: { 7: { mayor: "ja" } } }),
    /file 7/,
  );
});
