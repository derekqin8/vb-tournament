"use client";

import { useOffline } from "next/offline";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { LocalTime } from "./timer";

/** Picks up changes made on other phones. Anything half-typed stays as it is. `at` is when the page was last made. */
export function AutoRefresh({ at, seconds = 10 }: { at: number; seconds?: number }) {
  const router = useRouter();
  const offline = useOffline();
  useEffect(() => {
    // Next.js retries whatever was waiting once the connection is back.
    if (offline) return;
    const refresh = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    const timer = setInterval(refresh, seconds * 1000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [router, seconds, offline]);
  return offline ? (
    <p className="offline" role="status">No connection. This is from <LocalTime at={new Date(at).toISOString()} />. Anything you just sent will go through once you're back online.</p>
  ) : null;
}
