export type VoteChoice = "ja" | "nein" | "enthaltung" | "keine";

/** Choices nobody made are absent. */
export type VoteCounts = Partial<Record<VoteChoice, number>>;

/**
 * Council roll calls, read by the syndication repository from pictures of the
 * voting panel. Keyed by the numeric OParl file id, not by paper.
 */
export interface PaperVoteIndex {
  version: number;
  /** Group id to display name. */
  groups: Record<string, string>;
  votes: Record<
    string,
    {
      /** Includes the mayor, who has a vote. */
      total: VoteCounts;
      mayor: VoteChoice;
      /** Without the mayor; absent when a group label could not be read. */
      groups?: Record<string, VoteCounts>;
    }
  >;
}
