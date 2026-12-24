import type {
  AuxiliaryFile,
  PaperVoteIndex,
  VoteChoice,
  VoteCounts,
} from "./types/index.ts";
import { getOParlEntityId } from "./utils.ts";

/** In reading order, for the bar, its legend and the table alike. */
export const VOTE_CHOICES: readonly VoteChoice[] = [
  "ja",
  "nein",
  "enthaltung",
  "keine",
];

export interface VoteRow {
  name: string;
  counts: VoteCounts;
}

export interface PaperVote {
  fileId: string;
  /** What was voted on, as far as the file name says; empty for a bare name. */
  subject: string;
  sourceUrl: string;
  total: VoteCounts;
  /** Largest group first, the mayor last. Empty when groups are unknown. */
  rows: VoteRow[];
}

const countVotes = (counts: VoteCounts): number =>
  VOTE_CHOICES.reduce((sum, choice) => sum + (counts[choice] ?? 0), 0);

/** "Abstimmungsergebnis GR_ TOP 8" → "TOP 8"; the word is misspelt at times. */
export function formatVoteSubject(fileName: string): string {
  return fileName
    .replace(/_+/g, " ")
    .replace(/abstimm[a-zäöü]*?ergebnis(se)?|abstimmung/i, " ")
    .replace(/\bGR\b/, " ")
    .replace(/\s+/g, " ")
    .replace(/^[\s:.,–-]+|[\s:,–-]+$/g, "");
}

export function buildPaperVotes(
  files: readonly AuxiliaryFile[],
  index: PaperVoteIndex,
): PaperVote[] {
  return files.flatMap((file) => {
    const fileId = getOParlEntityId(file.id);
    const vote = index.votes[fileId];
    if (!vote) return [];

    const rows = Object.entries(vote.groups ?? {})
      .map(([id, counts]) => ({ name: index.groups[id] ?? id, counts }))
      .sort(
        (left, right) =>
          countVotes(right.counts) - countVotes(left.counts) ||
          left.name.localeCompare(right.name, "de"),
      );
    if (rows.length > 0) rows.push({ name: "OB", counts: { [vote.mayor]: 1 } });

    return [
      {
        fileId,
        subject: formatVoteSubject(file.name),
        sourceUrl: file.accessUrl,
        total: vote.total,
        rows,
      },
    ];
  });
}
