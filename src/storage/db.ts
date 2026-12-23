import { Dexie, type EntityTable } from "dexie";
import type { ManualCitation, Paper, Reference } from "../domain/types.ts";

export class PaperGraphDb extends Dexie {
  papers!: EntityTable<Paper, "id">;
  references!: EntityTable<Reference, "id">;
  manualCitations!: EntityTable<ManualCitation, "id">;

  constructor(name = "paper-graph") {
    super(name);
    this.version(1).stores({
      papers: "id",
      references: "id, paperId, linkedPaperId",
      manualCitations: "id, citingId, citedId",
    });
  }
}
