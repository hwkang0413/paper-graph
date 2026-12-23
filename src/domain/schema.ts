import { z } from "zod";
import type { ManualCitation, Paper, Reference } from "./types.ts";

const id = z.string().min(1);
const text = z.string().nullable();
const parsedFields = { authors: z.array(z.string()), year: z.number().int().nullable(), doi: text, arxivId: text };

export const paperSchema: z.ZodType<Paper> = z.object({
  id,
  title: z.string().min(1),
  ...parsedFields,
  venue: text,
  abstract: text,
  memo: z.string(),
  readStatus: z.enum(["unread", "reading", "read"]),
  needsReview: z.boolean(),
  editedFields: z.array(z.string()),
});

export const referenceSchema: z.ZodType<Reference> = z.object({
  id,
  paperId: id,
  order: z.number().int().nonnegative(),
  rawText: z.string(),
  title: text,
  ...parsedFields,
  parsedBy: z.enum(["llm", "rules", "manual"]),
  status: z.enum(["linked", "review", "unregistered", "ignored"]),
  linkedPaperId: id.nullable(),
  candidateIds: z.array(id),
  decidedByUser: z.boolean(),
});

export const manualCitationSchema: z.ZodType<ManualCitation> = z.object({ id, citingId: id, citedId: id });

export const FILE_FORMAT = "paper-graph";
export const FILE_VERSION = 1;

export const librarySchema = z
  .object({
    format: z.literal(FILE_FORMAT),
    version: z.literal(FILE_VERSION),
    papers: z.array(paperSchema),
    references: z.array(referenceSchema),
    manualCitations: z.array(manualCitationSchema),
  })
  .superRefine((library, context) => {
    const report = (path: (string | number)[], message: string) => context.addIssue({ code: "custom", path, message });
    const paperIds = new Set(library.papers.map((paper) => paper.id));
    for (const key of ["papers", "references", "manualCitations"] as const) {
      const seen = new Set<string>();
      library[key].forEach((item, i) => {
        if (seen.has(item.id)) report([key, i, "id"], `식별자가 중복됩니다: ${item.id}`);
        seen.add(item.id);
      });
    }
    library.references.forEach((reference, i) => {
      if (!paperIds.has(reference.paperId)) report(["references", i, "paperId"], "없는 논문을 가리킵니다.");
      if (reference.status === "linked" && !reference.linkedPaperId) report(["references", i, "linkedPaperId"], "연결된 논문이 비어 있습니다.");
      if (reference.linkedPaperId && !paperIds.has(reference.linkedPaperId)) report(["references", i, "linkedPaperId"], "없는 논문을 가리킵니다.");
      if (reference.candidateIds.some((candidate) => !paperIds.has(candidate))) report(["references", i, "candidateIds"], "없는 논문을 가리킵니다.");
    });
    library.manualCitations.forEach((citation, i) => {
      if (!paperIds.has(citation.citingId)) report(["manualCitations", i, "citingId"], "없는 논문을 가리킵니다.");
      if (!paperIds.has(citation.citedId)) report(["manualCitations", i, "citedId"], "없는 논문을 가리킵니다.");
      if (citation.citingId === citation.citedId) report(["manualCitations", i], "자기 자신을 인용할 수 없습니다.");
    });
  });

export type Library = z.infer<typeof librarySchema>;
