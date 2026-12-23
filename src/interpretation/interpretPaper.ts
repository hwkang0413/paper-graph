import type { ParsedBy, ParsedFields } from "../domain/types.ts";
import { findDoubt } from "./confidence.ts";
import type { Interpreter } from "./interpreter.ts";
import { rulesInterpreter } from "./rules.ts";
import { findUnsupported } from "./verify.ts";

export interface InterpretedReference extends ParsedFields {
  parsedBy: ParsedBy;
}

/**
 * 규칙 기반을 기본으로 쓰고, 논문 저자와 의심스러운 참고문헌만 로컬 LLM에 맡긴다.
 * LLM이 없거나 답이 원문과 맞지 않으면 규칙 기반 결과를 쓴다.
 */
export class CombinedInterpreter {
  /** 마지막으로 LLM 호출이 실패한 이유. 화면에서 안내하는 데 쓴다. */
  llmFailure: string | null = null;
  private readonly llm: Interpreter | null;

  constructor(llm: Interpreter | null) {
    this.llm = llm;
  }

  async parseReference(rawText: string, signal?: AbortSignal): Promise<InterpretedReference> {
    const byRules = await rulesInterpreter.parseReference(rawText);
    if (findDoubt(byRules, rawText) === null) return { ...byRules, parsedBy: "rules" };
    const byLlm = await this.askLlm((llm) => llm.parseReference(rawText, signal), signal);
    if (!byLlm || findUnsupported(byLlm, rawText).length > 0) return { ...byRules, parsedBy: "rules" };
    return { ...byLlm, parsedBy: "llm" };
  }

  async parseAuthors(title: string, headerText: string, signal?: AbortSignal): Promise<{ authors: string[]; parsedBy: ParsedBy }> {
    const authors = await this.askLlm((llm) => llm.parseAuthors(title, headerText, signal), signal);
    if (authors && authors.length > 0 && findUnsupported({ title: null, authors, year: null }, headerText).length === 0) {
      return { authors, parsedBy: "llm" };
    }
    return { authors: await rulesInterpreter.parseAuthors(title, headerText), parsedBy: "rules" };
  }

  private async askLlm<T>(ask: (llm: Interpreter) => Promise<T>, signal?: AbortSignal): Promise<T | null> {
    if (!this.llm) return null;
    try {
      return await ask(this.llm);
    } catch (error) {
      signal?.throwIfAborted();
      this.llmFailure = error instanceof Error ? error.message : String(error);
      return null;
    }
  }
}
