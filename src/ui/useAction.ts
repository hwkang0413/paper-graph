import { useCallback, useState } from "react";

/** 저장 작업을 실행하고, 실패하면 화면에 보여 줄 이유를 남긴다. */
export function useAction() {
  const [error, setError] = useState<string | null>(null);
  const run = useCallback(async (action: () => Promise<unknown>): Promise<boolean> => {
    setError(null);
    try {
      await action();
      return true;
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
      return false;
    }
  }, []);
  return { error, run };
}
