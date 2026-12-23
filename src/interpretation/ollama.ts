import { z } from "zod";
import type { ParsedFields } from "../domain/types.ts";
import type { Interpreter } from "./interpreter.ts";
import { joinKoreanName } from "./names.ts";
import { findYear } from "./rules.ts";

export const DEFAULT_MODEL = "qwen3.5:2b-q4_K_M";
export const DEFAULT_BASE_URL = "http://localhost:11434";

const referenceSchema = z.object({
  title: z.string().nullable(),
  authors: z.array(z.string()),
});
const authorsSchema = z.object({ authors: z.array(z.string()) });

const REFERENCE_PROMPT = `Extract the bibliographic fields from this reference.
- Copy text exactly as written. Never translate, romanize or complete it.
- title: the title of the cited work only, not the journal, conference or publisher. Use null if the reference gives no title.
- authors: one array item per person, without "and" or "et al.".

Reference:
`;

const AUTHORS_PROMPT = `Below is the text between the title and the abstract of a paper.
List the authors in order, one array item per person. Copy names exactly as written.
Leave out affiliations, addresses, e-mails, footnote marks and notes.

`;

export type OllamaStatus =
  | { state: "ready"; models: string[] }
  | { state: "model-missing"; models: string[] }
  | { state: "offline" };

/** Ollama가 켜져 있고 모델이 설치되어 있는지 확인한다. */
export async function checkOllama(model = DEFAULT_MODEL, baseUrl = DEFAULT_BASE_URL): Promise<OllamaStatus> {
  try {
    const response = await fetch(`${baseUrl}/api/tags`, { signal: AbortSignal.timeout(3000) });
    if (!response.ok) return { state: "offline" };
    const body = (await response.json()) as { models: { name: string }[] };
    const models = body.models.map(({ name }) => name);
    return { state: models.includes(model) ? "ready" : "model-missing", models };
  } catch {
    return { state: "offline" };
  }
}

export interface OllamaOptions {
  model?: string;
  baseUrl?: string;
  timeoutMs?: number;
}

export class OllamaInterpreter implements Interpreter {
  private readonly model: string;
  private readonly baseUrl: string;
  private readonly timeoutMs: number;

  constructor(options: OllamaOptions = {}) {
    this.model = options.model ?? DEFAULT_MODEL;
    this.baseUrl = options.baseUrl ?? DEFAULT_BASE_URL;
    this.timeoutMs = options.timeoutMs ?? 60_000;
  }

  async parseReference(rawText: string, signal?: AbortSignal): Promise<ParsedFields> {
    const answer = await this.ask(REFERENCE_PROMPT + rawText, referenceSchema, signal);
    return {
      title: answer.title?.trim() || null,
      authors: cleanNames(answer.authors),
      // 연도는 LLM이 자주 빠뜨려 코드로 찾는다. (scripts/measure-accuracy.ts로 확인)
      year: findYear(rawText),
    };
  }

  async parseAuthors(title: string, headerText: string, signal?: AbortSignal): Promise<string[]> {
    const answer = await this.ask(`${AUTHORS_PROMPT}Title: ${title}\n\n${headerText}`, authorsSchema, signal);
    return cleanNames(answer.authors);
  }

  private async ask<T>(prompt: string, schema: z.ZodType<T>, signal?: AbortSignal): Promise<T> {
    const timeout = AbortSignal.timeout(this.timeoutMs);
    const response = await fetch(`${this.baseUrl}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      body: JSON.stringify({
        model: this.model,
        stream: false,
        think: false,
        format: z.toJSONSchema(schema),
        // 원문을 그대로 옮기는 작업이므로 무작위성과 반복 억제를 끈다.
        options: { temperature: 0, presence_penalty: 0, num_ctx: 4096, num_predict: 1024 },
        messages: [{ role: "user", content: prompt }],
      }),
    });
    if (!response.ok) throw new Error(`Ollama 요청 실패 (${response.status}): ${await response.text()}`);
    const body = (await response.json()) as { message: { content: string } };
    return schema.parse(JSON.parse(body.message.content));
  }
}

function cleanNames(names: string[]): string[] {
  return names
    .map((name) => name.replace(/^(?:and|&)\s+/i, "").replace(/[*∗†‡§¶]+/g, "").replace(/[\s,;]+$/, "").trim())
    .map(joinKoreanName)
    .filter((name) => name !== "" && !/^et al\.?$/i.test(name));
}
