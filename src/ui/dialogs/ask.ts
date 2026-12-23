import { create } from "zustand";

export interface Choice<T extends string = string> {
  value: T;
  label: string;
  tone?: "primary" | "danger";
}

export interface Question<T extends string = string> {
  title: string;
  /** 줄마다 한 문단 */
  body: string[];
  choices: Choice<T>[];
  /** Esc로 닫았을 때의 답 */
  dismiss: T;
}

interface Pending {
  question: Question;
  answer(value: string): void;
}

export const useQuestions = create<{ pending: Pending[] }>(() => ({ pending: [] }));

/** 대화 상자로 묻고 답을 기다린다. 여러 개를 물으면 차례로 보여 준다. */
export function ask<const T extends string>(question: Question<T>, signal?: AbortSignal): Promise<T> {
  return new Promise((resolve) => {
    const answer = (value: string) => {
      useQuestions.setState(({ pending }) => ({ pending: pending.filter((item) => item !== entry) }));
      signal?.removeEventListener("abort", onAbort);
      resolve(value as T);
    };
    const entry: Pending = { question, answer };
    const onAbort = () => answer(question.dismiss);
    if (signal?.aborted) return resolve(question.dismiss);
    signal?.addEventListener("abort", onAbort);
    useQuestions.setState(({ pending }) => ({ pending: [...pending, entry] }));
  });
}

export async function confirm(title: string, body: string[], label: string, tone: "primary" | "danger" = "primary"): Promise<boolean> {
  const choices: Choice<"yes" | "no">[] = [{ value: "no", label: "취소" }, { value: "yes", label, tone }];
  return (await ask({ title, body, choices, dismiss: "no" })) === "yes";
}

export async function notify(title: string, body: string[]): Promise<void> {
  await ask({ title, body, choices: [{ value: "ok", label: "확인", tone: "primary" }], dismiss: "ok" });
}
