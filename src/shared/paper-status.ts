import type { ResolvedConsultation } from "./types/index.ts";
import { compareDateStrings, getDateTimestamp } from "./utils.ts";

/** Badge colour key — keep in sync with the `tone-*` classes in `PaperHeader.astro`. */
export type PaperStatusTone =
  "approved" | "rejected" | "scheduled" | "discussed" | "published";

/**
 * What a recorded result means for the paper. The RIS writes free text into
 * `result`, and most of it is not a decision: a paper that was noted, referred
 * or postponed has a result without having been decided.
 */
export type ConsultationOutcome =
  | "approved"
  | "partial"
  | "rejected"
  | "withdrawn"
  | "settled"
  | "noted"
  | "deferred"
  | "referred"
  | "prepared"
  | "discussed";

export interface PaperStatus {
  tone: PaperStatusTone;
  label: string;
  /**
   * The one consultation the status is about — the conclusion if there is one,
   * otherwise the next scheduled date, otherwise the last debate. The label
   * alone says "Zur Beratung vorgesehen" without saying *when* or *where*,
   * which is the first follow-up question for every kind of reader. It needs no
   * label of its own: `label` already names which case this is.
   *
   * Absent when no consultation qualifies — a paper that is merely published,
   * or one whose consultations have no meeting attached.
   */
  highlight?: ResolvedConsultation;
}

const OUTCOME_LABELS: Record<ConsultationOutcome, string> = {
  approved: "Beschlossen",
  partial: "Teilweise beschlossen",
  rejected: "Abgelehnt",
  withdrawn: "Zurückgezogen",
  settled: "Erledigt",
  noted: "Zur Kenntnis genommen",
  deferred: "Vertagt",
  referred: "Weiterverwiesen",
  prepared: "Vorberaten",
  discussed: "Beraten",
};

const SCHEDULED_LABEL = "Zur Beratung vorgesehen";
const PUBLISHED_LABEL = "Veröffentlicht";

const OUTCOMES = Object.keys(OUTCOME_LABELS) as ConsultationOutcome[];

/** Every label a status bar can show; search excerpts strip them. */
export const PAPER_STATUS_LABELS: readonly string[] = [
  ...Object.values(OUTCOME_LABELS),
  SCHEDULED_LABEL,
  PUBLISHED_LABEL,
];

/** First match wins, so the order carries meaning where wordings overlap. */
const OUTCOME_PATTERNS: readonly [RegExp, ConsultationOutcome][] = [
  [/zurückgezogen/, "withdrawn"],
  // "mit Stellungnahme einverstanden": the applicants accept the
  // administration's answer, so the motion ends without a vote.
  [/erledigt|übernommen|mit stellungnahme einverstanden/, "settled"],
  [/^teilweise/, "partial"],
  [/abgelehnt/, "rejected"],
  [/vertagt|abgesetzt|wiedervorlage|angehalten/, "deferred"],
  [
    /verwiesen|weiterbehandlung|weitere beratung|beratung im fachgremium/,
    "referred",
  ],
  [/vorberaten/, "prepared"],
  [
    /zugestimmt|zustimmung|beschlossen|einverstanden|genehmigt|gewählt/,
    "approved",
  ],
  [/kenntnis/, "noted"],
];

/** Outcomes that end the matter; everything else leaves the paper open. */
const CONCLUSIVE_OUTCOMES: ReadonlySet<ConsultationOutcome> = new Set([
  "approved",
  "partial",
  "rejected",
  "withdrawn",
  "settled",
]);

const VOTED_OUTCOMES: ReadonlySet<ConsultationOutcome> = new Set([
  "approved",
  "partial",
  "rejected",
]);

/** Roles in which a body only advises: its vote is a recommendation. */
const ADVISORY_ROLES: ReadonlySet<string> = new Set([
  "Vorberatung",
  "Anhörung",
]);

export function isUpcomingMeeting(
  meeting: ResolvedConsultation["meeting"],
  now: number,
): boolean {
  const start = meeting ? getDateTimestamp(meeting.start) : undefined;
  return start !== undefined && start > now;
}

/**
 * Chronological order. Consultations whose meeting is unknown or undated fall
 * back to their own creation date so they still land somewhere sensible.
 */
export function orderConsultations(
  consultations: readonly ResolvedConsultation[],
): ResolvedConsultation[] {
  return [...consultations].sort((left, right) =>
    compareDateStrings(
      left.meeting?.start ?? left.consultation.created,
      right.meeting?.start ?? right.consultation.created,
    ),
  );
}

/** The recorded outcome of a consultation, or `""` when there is none yet. */
export function getConsultationResult(
  consultation: ResolvedConsultation,
): string {
  return consultation.agendaItem?.result?.trim() ?? "";
}

/** What the wording of a recorded result says on its own. */
function classifyResult(result: string): ConsultationOutcome {
  const text = result.toLocaleLowerCase("de-DE");
  return (
    OUTCOME_PATTERNS.find(([pattern]) => pattern.test(text))?.[1] ?? "discussed"
  );
}

/** Colour for a result shown as recorded, such as on a meeting's agenda. */
export function getResultTone(result: string): PaperStatusTone {
  return outcomeTone(classifyResult(result));
}

/** Classifies the recorded result, or `undefined` when there is none yet. */
export function getConsultationOutcome(
  resolved: ResolvedConsultation,
): ConsultationOutcome | undefined {
  const result = getConsultationResult(resolved);
  if (!result) return undefined;

  const outcome = classifyResult(result);
  const role = resolved.consultation.role?.trim() ?? "";
  return VOTED_OUTCOMES.has(outcome) && ADVISORY_ROLES.has(role)
    ? "prepared"
    : outcome;
}

/** Whether this consultation voted on the paper itself, not on advice. */
export function isDecision(resolved: ResolvedConsultation): boolean {
  const outcome = getConsultationOutcome(resolved);
  return outcome !== undefined && VOTED_OUTCOMES.has(outcome);
}

function isConclusive(resolved: ResolvedConsultation): boolean {
  const outcome = getConsultationOutcome(resolved);
  return outcome !== undefined && CONCLUSIVE_OUTCOMES.has(outcome);
}

/**
 * Where a paper stands in the council process, and which consultation says so.
 * In order of precedence: a scheduled meeting that is still to decide, the last
 * conclusive result, any other scheduled meeting, the last debate. A concluded
 * paper therefore stays concluded when it is merely reported to another body
 * later, but one committee's vote does not pre-empt the council's.
 */
export function derivePaperStatus(
  consultations: readonly ResolvedConsultation[],
  now: number = Date.now(),
): PaperStatus {
  const ordered = orderConsultations(consultations);
  const upcoming = ordered.filter(
    (resolved) =>
      isUpcomingMeeting(resolved.meeting, now) &&
      !getConsultationResult(resolved),
  );
  const concluded = ordered.findLast(isConclusive);
  const nextStep =
    !concluded ||
    upcoming.some(
      ({ consultation }) => consultation.role?.trim() === "Entscheidung",
    )
      ? upcoming[0]
      : undefined;

  if (nextStep) {
    return { tone: "scheduled", label: SCHEDULED_LABEL, highlight: nextStep };
  }

  const highlight =
    concluded ??
    ordered.findLast(
      (resolved) => resolved.meeting || getConsultationResult(resolved),
    );
  // Consultations without any meeting attached still mean the paper has been
  // through committee, even though none of them can be highlighted.
  if (!highlight && consultations.length === 0) {
    return { tone: "published", label: PUBLISHED_LABEL };
  }

  const outcome =
    (highlight && getConsultationOutcome(highlight)) ?? "discussed";
  return { ...getOutcomeStatus(outcome), highlight };
}

/** The status one recorded result stands for on its own. */
export function getOutcomeStatus(
  outcome: ConsultationOutcome,
): Pick<PaperStatus, "tone" | "label"> {
  return { tone: outcomeTone(outcome), label: OUTCOME_LABELS[outcome] };
}

/**
 * The status to print on a result card, read back from its indexed label.
 * "Veröffentlicht" and "Beraten" say only that nothing is recorded yet, so
 * cards leave them out.
 */
export function getCardStatus(
  label: string | undefined,
): Pick<PaperStatus, "tone" | "label"> | undefined {
  if (label === SCHEDULED_LABEL) return { tone: "scheduled", label };
  const outcome = OUTCOMES.find((key) => OUTCOME_LABELS[key] === label);
  return outcome && outcome !== "discussed"
    ? getOutcomeStatus(outcome)
    : undefined;
}

function outcomeTone(outcome: ConsultationOutcome): PaperStatusTone {
  if (outcome === "approved" || outcome === "partial") return "approved";
  return outcome === "rejected" ? "rejected" : "discussed";
}
