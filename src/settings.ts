import { create } from "zustand";
import { persist } from "zustand/middleware";
import { DEFAULT_MODEL } from "./interpretation/ollama.ts";

interface Settings {
  useLlm: boolean;
  model: string;
  update(changes: Partial<Pick<Settings, "useLlm" | "model">>): void;
}

export const useSettings = create<Settings>()(
  persist((set) => ({ useLlm: true, model: DEFAULT_MODEL, update: (changes) => set(changes) }), { name: "paper-graph-settings" }),
);
