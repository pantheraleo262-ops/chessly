"use client";

import { useSyncExternalStore } from "react";
import { Analytics } from "@vercel/analytics/next";

function subscribeOnline(callback: () => void): () => void {
  if (typeof window === "undefined") return () => undefined;
  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);
  return () => {
    window.removeEventListener("online", callback);
    window.removeEventListener("offline", callback);
  };
}

function getShouldTrackSnapshot(): boolean {
  if (typeof window === "undefined" || typeof navigator === "undefined") return false;
  if (navigator.onLine === false) return false;
  const host = window.location.hostname;
  return host !== "localhost" && host !== "127.0.0.1" && host !== "::1";
}

/**
 * Renders Vercel Web Analytics only when online and non-local so
 * local Windows launches and offline PWA runs stay 100% error-free.
 */
export function OnlineAnalytics() {
  const shouldTrack = useSyncExternalStore(
    subscribeOnline,
    getShouldTrackSnapshot,
    () => false,
  );
  if (!shouldTrack) return null;
  return <Analytics />;
}
