import assert from "node:assert/strict";
import test from "node:test";
import {
  getResultTone,
  derivePaperStatus,
  isDecision,
  PAPER_STATUS_LABELS,
} from "../src/shared/paper-status.ts";
import { STATUS_EXPLANATIONS } from "../src/shared/status-explanations.ts";
import { excerptBodyStart } from "../src/shared/search-presentation.ts";

const NOW = Date.parse("2026-11-01T12:00:00Z");
const PAST = "2026-10-01T15:00:00Z";
const LATER_PAST = "2026-10-20T15:00:00Z";
const FUTURE = "2026-11-20T15:00:00Z";

const step = (start, result, role = "Entscheidung") => ({
  consultation: { id: start, role, created: PAST },
  meeting: start ? { id: start, name: "Gemeinderat", start } : undefined,
  agendaItem: { result },
});
const status = (...steps) => derivePaperStatus(steps, NOW);

test("results are labelled by what they mean, not by being present", () => {
  const cases = {
    "einstimmig beschlossen": ["Beschlossen", "approved"],
    "mehrheitlich zugestimmt zu geändertem Beschlusstext": [
      "Beschlossen",
      "approved",
    ],
    "zur Kenntnis genommen + mehrheitliche Zustimmung": [
      "Beschlossen",
      "approved",
    ],
    "teilweise abgelehnt": ["Teilweise beschlossen", "approved"],
    "mehrheitlich abgelehnt": ["Abgelehnt", "rejected"],
    "Stimmengleichheit - abgelehnt": ["Abgelehnt", "rejected"],
    "Antrag zurückgezogen": ["Zurückgezogen", "discussed"],
    "erledigt durch Stellungnahme der Verwaltung": ["Erledigt", "discussed"],
    "mit Stellungnahme einverstanden": ["Erledigt", "discussed"],
    Kenntnisnahme: ["Zur Kenntnis genommen", "discussed"],
    vertagt: ["Vertagt", "discussed"],
    "Verwiesen in Ausschuss für Umwelt und Gesundheit": [
      "Weiterverwiesen",
      "discussed",
    ],
    "vorberaten ohne Änderungen": ["Vorberaten", "discussed"],
    "keine Abstimmung": ["Beraten", "discussed"],
  };
  for (const [result, [label, tone]] of Object.entries(cases)) {
    const actual = status(step(PAST, result));
    assert.deepEqual([actual.label, actual.tone], [label, tone], result);
  }
});

test("an advisory vote is not a decision", () => {
  const advisory = step(PAST, "einstimmig zugestimmt", "Vorberatung");
  assert.equal(status(advisory).label, "Vorberaten");
  assert.equal(isDecision(advisory), false);
  assert.equal(isDecision(step(PAST, "einstimmig zugestimmt")), true);
});

test("a pending meeting outranks an inconclusive result", () => {
  const next = step(FUTURE, null, "Kenntnisnahme");
  const actual = status(step(PAST, "Kenntnisnahme"), next);
  assert.equal(actual.tone, "scheduled");
  assert.equal(actual.highlight, next);
});

test("a decision yields only to a meeting that is still to decide", () => {
  const decided = step(PAST, "einstimmig zugestimmt");
  assert.equal(status(decided, step(FUTURE, null)).tone, "scheduled");
  assert.equal(
    status(decided, step(FUTURE, null, "Kenntnisnahme")).highlight,
    decided,
  );
});

test("a decision survives being reported afterwards", () => {
  const decided = step(PAST, "mehrheitlich abgelehnt");
  assert.equal(
    status(decided, step(LATER_PAST, "Kenntnisnahme")).highlight,
    decided,
  );
});

test("papers without results or meetings keep their plain status", () => {
  assert.equal(status().label, "Veröffentlicht");
  assert.equal(status(step(PAST, null)).label, "Beraten");
  assert.equal(status(step(undefined, null)).label, "Beraten");
});

test("search excerpts skip every status label", () => {
  for (const label of PAPER_STATUS_LABELS) {
    const text = `${label}. Der eigentliche Text`;
    assert.equal(
      text.slice(excerptBodyStart(text, "")),
      "Der eigentliche Text",
    );
  }
});

test("the help page explains exactly the labels in use", () => {
  assert.deepEqual(
    Object.keys(STATUS_EXPLANATIONS).sort(),
    [...PAPER_STATUS_LABELS].sort(),
  );
});

test("agenda results are coloured by their wording", () => {
  assert.equal(getResultTone("einstimmig beschlossen"), "approved");
  assert.equal(getResultTone("mehrheitlich abgelehnt"), "rejected");
  assert.equal(getResultTone("vertagt"), "discussed");
  assert.equal(getResultTone("unbekannter Wortlaut"), "discussed");
});
