export type PaperRelationKind =
  | "superordinated"
  | "subordinated"
  | "reference-family"
  | "cites"
  | "cited-by"
  | "same-title";

/** Related record basename to the reasons for the link. */
export type PaperRelations = Record<string, PaperRelationKind[]>;

/**
 * Mirror artifact, keyed by record basename. Every link is listed from both sides.
 * Its published JSON Schema documents which paper each kind describes.
 */
export interface PaperRelationIndex {
  version: number;
  papers: Record<string, PaperRelations | undefined>;
}
