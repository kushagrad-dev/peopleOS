import { useEffect, useEffectEvent } from "react";

// Mount-only requests share cancellation, including the StrictMode remount.
export function useInitialRequest(load: (signal: AbortSignal) => Promise<void>) {
  const request = useEffectEvent(load);
  useEffect(() => {
    const controller = new AbortController();
    void request(controller.signal);
    return () => controller.abort();
  }, []);
}
