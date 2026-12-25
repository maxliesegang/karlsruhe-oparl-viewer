import { BULK_MODIFIED_DATE } from "./constants.ts";
import {
  derivePaperStatus,
  getCardStatus,
  getConsultationResult,
} from "./paper-status.ts";
import type { Paper, ResolvedConsultation } from "./types/index.ts";
import { formatDateShort, getDateTimestamp } from "./utils.ts";

/**
 * What a reader who watches a paper wants to hear about, as published in
 * `/vorlagen-stand/<year>.json` and remembered in the browser. Status and
 * meeting are compared as well as the date, because the RIS often records a
 * result on the agenda item without touching the paper's `modified`.
 */
export interface PaperState {
  /** Creation, last genuine modification or recorded result: the latest. */
  changed: string;
  status: string;
  /** Start of the scheduled meeting, empty when none is scheduled. */
  meeting: string;
}

export interface PaperChange {
  label: string;
  tone: string;
}

export function latestPaperChange(
  created: string | undefined,
  modified: string | undefined,
  result = "",
): string {
  const genuine = modified?.startsWith(BULK_MODIFIED_DATE) ? "" : modified;
  const latest = Math.max(
    getDateTimestamp(created) ?? 0,
    getDateTimestamp(genuine) ?? 0,
    getDateTimestamp(result) ?? 0,
  );
  return latest ? new Date(latest).toISOString() : "";
}

/** When the latest result was recorded, which the paper's date often omits. */
export function latestPaperResult(
  consultations: readonly ResolvedConsultation[],
): string {
  return consultations.reduce((latest, resolved) => {
    if (!getConsultationResult(resolved)) return latest;
    const recorded = latestPaperChange(
      undefined,
      resolved.agendaItem?.modified,
    );
    return recorded > latest ? recorded : latest;
  }, "");
}

export function buildPaperState(
  paper: Pick<Paper, "created" | "modified">,
  consultations: readonly ResolvedConsultation[],
): PaperState {
  const status = derivePaperStatus(consultations);
  return {
    changed: latestPaperChange(
      paper.created,
      paper.modified,
      latestPaperResult(consultations),
    ),
    status: status.label,
    meeting:
      status.tone === "scheduled"
        ? (status.highlight?.meeting?.start ?? "")
        : "",
  };
}

/**
 * The most telling difference between what was seen and what is published, or
 * `undefined` when there is none. "Beraten" and "Veröffentlicht" say only that
 * nothing is recorded yet, so a meeting date merely passing is not news.
 */
export function describePaperChange(
  seen: PaperState,
  current: PaperState,
): PaperChange | undefined {
  const status = getCardStatus(current.status);
  if (
    status &&
    (status.label !== seen.status || current.meeting !== seen.meeting)
  )
    return status.tone === "scheduled" && current.meeting
      ? {
          label: `Beratung am ${formatDateShort(current.meeting)}`,
          tone: "scheduled",
        }
      : status;
  return current.changed > seen.changed
    ? { label: "Aktualisiert", tone: "" }
    : undefined;
}

/** One small file per year of the reference; a few records carry no year. */
export function paperStateShard(routeReference: string): string {
  return /^(\d{4})-/.exec(routeReference)?.[1] ?? "sonstige";
}
