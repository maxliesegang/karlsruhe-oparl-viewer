import assert from "node:assert/strict";
import test from "node:test";

// CI builds in UTC. Pin it here so a missing `timeZone` also fails on a
// developer machine that happens to run in German time.
process.env.TZ = "UTC";

const { formatDateLong, formatDateShort, formatDateTime, formatMonthLong } =
  await import("../src/shared/utils.ts");
const { formatMeetingDayAndTime, groupMeetingsByMonth } =
  await import("../src/shared/meeting-presentation.ts");
const { getMeetingMonth, getMeetingYear } =
  await import("../src/shared/meeting-archive.ts");

test("meeting times are Karlsruhe time in winter and summer", () => {
  assert.equal(new Date().getTimezoneOffset(), 0);
  assert.equal(
    formatMeetingDayAndTime("2026-12-15T15:30:00+01:00").time,
    "15:30",
  );
  assert.equal(
    formatMeetingDayAndTime("2026-07-14T15:30:00+02:00").time,
    "15:30",
  );
  assert.match(formatDateTime("2026-12-15T15:30:00+01:00"), /15:30/);
  assert.match(formatDateTime("2026-07-14T15:30:00+02:00"), /15:30/);
});

test("a local midnight stays on its own day, month and year", () => {
  const start = "2027-01-01T00:00:00+01:00";
  assert.equal(formatDateShort(start), "01.01.2027");
  assert.equal(formatDateLong(start), "1. Januar 2027");
  assert.equal(formatMonthLong(start), "Januar 2027");
  assert.equal(getMeetingYear(start), "2027");
  assert.equal(getMeetingMonth(start), "01");
  assert.deepEqual(
    groupMeetingsByMonth([{ start }]).map(({ key, label }) => [key, label]),
    [["2027-01", "Januar 2027"]],
  );
});
