import { useEffect, useState } from "react";
import type { Library } from "../domain/schema.ts";
import { repository } from "../services.ts";

export type LibraryState = { state: "loading" } | { state: "error"; message: string } | { state: "ready"; library: Library };

export function useLibrary(): LibraryState {
  const [result, setResult] = useState<LibraryState>({ state: "loading" });
  useEffect(
    () =>
      repository.observe(
        (library) => setResult({ state: "ready", library }),
        (error) => setResult({ state: "error", message: error instanceof Error ? error.message : String(error) }),
      ),
    [],
  );
  return result;
}
