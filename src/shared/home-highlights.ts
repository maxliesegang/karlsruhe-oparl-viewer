import { getConsultationOutcome, isDecision } from "./paper-status.ts";
import { followUpBase } from "./search-presentation.ts";
import type { Meeting, Paper, ResolvedConsultation } from "./types/index.ts";
import { getDateTimestamp, getEffectiveMeetingEnd } from "./utils.ts";

/**
 * What the home page shows before anyone searches: the council's latest
 * decisions and the papers next on an agenda. Both are picked by rule, never by
 * topic, so the page makes no editorial choice.
 */

export interface PaperWithConsultations {
  paper: Paper;
  consultations: readonly ResolvedConsultation[];
}

export interface PaperHighlight {
  paper: Paper;
  resolved: ResolvedConsultation;
  meeting: Meeting;
}

const isPublic = ({ agendaItem }: ResolvedConsultation): boolean =>
  agendaItem !== undefined && agendaItem.public !== false;

const compareAgendaOrder = (
  left: PaperHighlight,
  right: PaperHighlight,
): number =>
  (left.resolved.agendaItem?.number ?? "").localeCompare(
    right.resolved.agendaItem?.number ?? "",
    "de-DE",
    { numeric: true },
  );

/** Rejected or passed against dissent — what a reader is likeliest to ask about. */
function isContested(resolved: ResolvedConsultation): boolean {
  return (
    getConsultationOutcome(resolved) === "rejected" ||
    /mehrheitlich/i.test(resolved.agendaItem?.result ?? "")
  );
}

/**
 * Amendments share the title of the paper they amend. Listed side by side, one
 * "Beschlossen" and one "Abgelehnt" would seem to contradict each other, so an
 * amendment (`2026/0884/1`) gives way to its paper when both were voted on.
 */
function withoutFollowUps(items: readonly PaperHighlight[]): PaperHighlight[] {
  const references = new Set(items.map(({ paper }) => paper.reference));
  const originals = new Set(
    items
      .filter(({ paper }) => !followUpBase(paper.reference))
      .map(({ paper }) => paper.name),
  );
  return items.filter(({ paper }) => {
    const base = followUpBase(paper.reference);
    return !base || !(references.has(base) || originals.has(paper.name));
  });
}

/**
 * Decisions of the body's most recent sitting that has any recorded, contested
 * ones first, otherwise in agenda order.
 */
export function selectLatestDecisions(
  entries: readonly PaperWithConsultations[],
  organizationId: string,
  limit: number,
  now: number = Date.now(),
): PaperHighlight[] {
  let latestStart = -Infinity;
  let latest: PaperHighlight[] = [];

  for (const { paper, consultations } of entries) {
    for (const resolved of consultations) {
      const { meeting } = resolved;
      const start = getDateTimestamp(meeting?.start);
      if (
        !meeting?.organization?.includes(organizationId) ||
        start === undefined ||
        start > now ||
        start < latestStart ||
        !isPublic(resolved) ||
        !isDecision(resolved)
      )
        continue;
      if (start > latestStart) {
        latestStart = start;
        latest = [];
      }
      if (!latest.some((item) => item.paper.id === paper.id))
        latest.push({ paper, resolved, meeting });
    }
  }

  return withoutFollowUps(latest)
    .sort(
      (left, right) =>
        Number(isContested(right.resolved)) -
          Number(isContested(left.resolved)) || compareAgendaOrder(left, right),
    )
    .slice(0, limit);
}

/**
 * Papers on the next agendas, soonest first. `perMeeting` keeps one long agenda
 * from filling the whole list.
 */
export function selectUpcomingPapers(
  entries: readonly PaperWithConsultations[],
  limit: number,
  perMeeting: number,
  now: number = Date.now(),
): PaperHighlight[] {
  const upcoming = entries
    .flatMap(({ paper, consultations }) =>
      consultations.flatMap((resolved) => {
        const { meeting } = resolved;
        return meeting &&
          isPublic(resolved) &&
          getEffectiveMeetingEnd(meeting.start, meeting.end).getTime() > now
          ? [{ paper, resolved, meeting }]
          : [];
      }),
    )
    .sort(
      (left, right) =>
        Date.parse(left.meeting.start) - Date.parse(right.meeting.start) ||
        left.meeting.id.localeCompare(right.meeting.id) ||
        compareAgendaOrder(left, right),
    );

  const papers = new Set<string>();
  const perMeetingCount = new Map<string, number>();
  return upcoming
    .filter(({ paper, meeting }) => {
      const count = perMeetingCount.get(meeting.id) ?? 0;
      if (papers.has(paper.id) || count >= perMeeting) return false;
      papers.add(paper.id);
      perMeetingCount.set(meeting.id, count + 1);
      return true;
    })
    .slice(0, limit);
}
