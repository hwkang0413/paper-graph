import { liveQuery } from "dexie";
import { buildCitations } from "../domain/citations.ts";
import type { Library } from "../domain/schema.ts";
import { FILE_FORMAT, FILE_VERSION } from "../domain/schema.ts";
import type { Paper, Reference } from "../domain/types.ts";
import { findDuplicate, matchReferences } from "../matching/match.ts";
import type { Work } from "../matching/score.ts";
import type { PaperGraphDb } from "./db.ts";

export type NewPaper = Partial<Omit<Paper, "id" | "editedFields">> & { title: string };
export type NewReference = Pick<Reference, "rawText" | "title" | "authors" | "year" | "doi" | "arxivId" | "parsedBy">;
export type PaperChanges = Partial<Omit<Paper, "id" | "editedFields">>;

/** 자동 분석이 채우는 항목. 사용자가 고치면 이후 자동 분석이 덮어쓰지 않는다. */
const ANALYZED_FIELDS = ["title", "authors", "year", "venue", "doi", "arxivId", "abstract"] as const;

/** 데이터를 바꾸는 유일한 통로. 모든 변경은 트랜잭션 하나로 처리하고, 끝에 참고문헌을 다시 비교한다. */
export class Repository {
  private readonly db: PaperGraphDb;

  constructor(db: PaperGraphDb) {
    this.db = db;
  }

  async load(): Promise<Library> {
    return this.db.transaction("r", this.tables(), async () => ({
      format: FILE_FORMAT,
      version: FILE_VERSION,
      papers: await this.db.papers.toArray(),
      references: await this.db.references.toArray(),
      manualCitations: await this.db.manualCitations.toArray(),
    }));
  }

  /** 데이터가 바뀔 때마다 전체를 알려 준다. 돌려준 함수를 부르면 멈춘다. */
  observe(onChange: (library: Library) => void, onError: (error: unknown) => void): () => void {
    const subscription = liveQuery(() => this.load()).subscribe(onChange, onError);
    return () => subscription.unsubscribe();
  }

  async citations() {
    const { references, manualCitations } = await this.load();
    return buildCitations(references, manualCitations);
  }

  /** 이미 등록된 같은 논문을 찾는다. */
  async findDuplicate(work: Work): Promise<Paper | null> {
    return findDuplicate(work, await this.db.papers.toArray());
  }

  async addPaper(paper: NewPaper, references: NewReference[] = []): Promise<string> {
    const id = crypto.randomUUID();
    await this.change(async () => {
      await this.db.papers.add(createPaper(id, paper));
      await this.db.references.bulkAdd(references.map((reference, order) => createReference(id, order, reference)));
    });
    return id;
  }

  /** 다시 분석한 결과를 기존 논문에 합친다. 사용자가 고친 항목과 정한 참고문헌은 그대로 둔다. */
  async mergePaper(id: string, paper: NewPaper, references: NewReference[]): Promise<void> {
    await this.change(async () => {
      const existing = await this.requirePaper(id);
      const changes: PaperChanges = {};
      for (const field of ANALYZED_FIELDS) {
        const value = paper[field];
        const isEmpty = value === undefined || value === null || (Array.isArray(value) && value.length === 0);
        if (!isEmpty && !existing.editedFields.includes(field)) Object.assign(changes, { [field]: value });
      }
      await this.db.papers.update(id, { ...changes, needsReview: paper.needsReview ?? existing.needsReview });
      if (references.length === 0) return;
      const old = await this.db.references.where({ paperId: id }).toArray();
      const decided = new Map(old.filter((reference) => reference.decidedByUser).map((reference) => [reference.rawText, reference]));
      const added = references.flatMap((reference, order) => (decided.has(reference.rawText) ? [] : [createReference(id, order, reference)]));
      await this.db.references.bulkDelete(old.filter((reference) => !reference.decidedByUser).map((reference) => reference.id));
      await this.db.references.bulkAdd(added);
    });
  }

  async updatePaper(id: string, changes: PaperChanges): Promise<void> {
    // 메모나 읽음 상태만 바뀌면 참고문헌을 다시 비교할 필요가 없다.
    const affectsMatching = ANALYZED_FIELDS.some((field) => field in changes);
    await this.change(async () => {
      const paper = await this.requirePaper(id);
      const edited = ANALYZED_FIELDS.filter((field) => field in changes);
      await this.db.papers.update(id, { ...changes, editedFields: [...new Set([...paper.editedFields, ...edited])] });
    }, affectsMatching);
  }

  async deletePaper(id: string): Promise<void> {
    await this.change(async () => {
      await this.db.papers.delete(id);
      await this.db.references.where({ paperId: id }).delete();
      await this.db.manualCitations.where("citingId").equals(id).or("citedId").equals(id).delete();
      await this.db.references.where({ linkedPaperId: id }).modify({ status: "unregistered", linkedPaperId: null, decidedByUser: false });
    });
  }

  /** 참고문헌을 사용자가 고른 논문에 연결한다. */
  async linkReference(id: string, paperId: string): Promise<void> {
    await this.change(async () => {
      const reference = await this.requireReference(id);
      await this.requirePaper(paperId);
      if (reference.paperId === paperId) throw new Error("논문이 자기 자신을 인용할 수 없습니다.");
      await this.db.references.update(id, { status: "linked", linkedPaperId: paperId, candidateIds: [], decidedByUser: true });
    });
  }

  async ignoreReference(id: string): Promise<void> {
    await this.change(async () => {
      await this.requireReference(id);
      await this.db.references.update(id, { status: "ignored", linkedPaperId: null, candidateIds: [], decidedByUser: true });
    });
  }

  /** 사용자가 정한 내용을 취소하고 자동 비교에 다시 맡긴다. */
  async resetReference(id: string): Promise<void> {
    await this.change(async () => {
      await this.requireReference(id);
      await this.db.references.update(id, { decidedByUser: false });
    });
  }

  /** 미등록 참고문헌을 논문으로 등록하고 연결한다. */
  async registerReference(id: string): Promise<string> {
    const paperId = crypto.randomUUID();
    await this.change(async () => {
      const { title, authors, year, doi, arxivId, rawText } = await this.requireReference(id);
      await this.db.papers.add(createPaper(paperId, { title: title ?? rawText, authors, year, doi, arxivId, needsReview: title === null }));
      await this.db.references.update(id, { status: "linked", linkedPaperId: paperId, candidateIds: [], decidedByUser: true });
    });
    return paperId;
  }

  async addCitation(citingId: string, citedId: string): Promise<void> {
    if (citingId === citedId) throw new Error("논문이 자기 자신을 인용할 수 없습니다.");
    await this.change(async () => {
      await this.requirePaper(citingId);
      await this.requirePaper(citedId);
      if (await this.hasCitation(citingId, citedId)) throw new Error("이미 등록된 인용 관계입니다.");
      await this.db.manualCitations.add({ id: crypto.randomUUID(), citingId, citedId });
    });
  }

  /** 자동으로 생긴 관계는 참고문헌을 무시로 바꿔, 다시 비교해도 되살아나지 않게 한다. */
  async removeCitation(citingId: string, citedId: string): Promise<void> {
    await this.change(async () => {
      await this.db.manualCitations.where({ citingId }).and((citation) => citation.citedId === citedId).delete();
      await this.db.references
        .where({ paperId: citingId })
        .and((reference) => reference.linkedPaperId === citedId)
        .modify({ status: "ignored", linkedPaperId: null, decidedByUser: true });
    });
  }

  /** 불러온 데이터로 전체를 바꾼다. */
  async replaceAll(library: Library): Promise<void> {
    await this.db.transaction("rw", this.tables(), async () => {
      await Promise.all(this.tables().map((table) => table.clear()));
      await this.db.papers.bulkAdd(library.papers);
      await this.db.references.bulkAdd(library.references);
      await this.db.manualCitations.bulkAdd(library.manualCitations);
    });
  }

  async clear(): Promise<void> {
    await this.replaceAll({ format: FILE_FORMAT, version: FILE_VERSION, papers: [], references: [], manualCitations: [] });
  }

  private tables() {
    return [this.db.papers, this.db.references, this.db.manualCitations];
  }

  private async change(work: () => Promise<void>, rematch = true): Promise<void> {
    await this.db.transaction("rw", this.tables(), async () => {
      await work();
      if (rematch) await this.rematch();
    });
  }

  private async rematch(): Promise<void> {
    const references = await this.db.references.toArray();
    const results = matchReferences(await this.db.papers.toArray(), references);
    const changed = references.flatMap((reference) => {
      const result = results.get(reference.id);
      const isSame =
        !result ||
        (result.status === reference.status &&
          result.linkedPaperId === reference.linkedPaperId &&
          result.candidateIds.join() === reference.candidateIds.join());
      return isSame ? [] : [{ ...reference, ...result }];
    });
    await this.db.references.bulkPut(changed);
  }

  private async hasCitation(citingId: string, citedId: string): Promise<boolean> {
    const references = await this.db.references.where({ paperId: citingId }).toArray();
    const manual = await this.db.manualCitations.where({ citingId }).toArray();
    return buildCitations(references, manual).some((citation) => citation.citedId === citedId);
  }

  private async requirePaper(id: string): Promise<Paper> {
    const paper = await this.db.papers.get(id);
    if (!paper) throw new Error("논문을 찾을 수 없습니다.");
    return paper;
  }

  private async requireReference(id: string): Promise<Reference> {
    const reference = await this.db.references.get(id);
    if (!reference) throw new Error("참고문헌을 찾을 수 없습니다.");
    return reference;
  }
}

function createPaper(id: string, paper: NewPaper): Paper {
  return {
    authors: [],
    year: null,
    venue: null,
    doi: null,
    arxivId: null,
    abstract: null,
    memo: "",
    readStatus: "unread",
    needsReview: false,
    ...paper,
    id,
    editedFields: [],
  };
}

function createReference(paperId: string, order: number, reference: NewReference): Reference {
  return { ...reference, id: crypto.randomUUID(), paperId, order, status: "unregistered", linkedPaperId: null, candidateIds: [], decidedByUser: false };
}
