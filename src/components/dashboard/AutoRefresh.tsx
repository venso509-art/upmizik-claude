"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

// Re-fetches the server component every `seconds` while the tab is visible,
// and once right away when the artist comes back to the tab.
export function AutoRefresh({ seconds = 60 }: { seconds?: number }) {
  const router = useRouter();
  useEffect(() => {
    let last = Date.now();
    const tick = () => {
      if (document.visibilityState !== "visible") return;
      if (Date.now() - last < seconds * 1000 - 500) return;
      last = Date.now();
      router.refresh();
    };
    const id = window.setInterval(tick, seconds * 1000);
    const onVisible = () => {
      if (document.visibilityState === "visible" && Date.now() - last > 15_000) {
        last = Date.now();
        router.refresh();
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [router, seconds]);
  return null;
}
