"use client";

import { useCallback, useSyncExternalStore } from "react";

/**
 * Which screen corner the Help Assistant launcher sits in. The practitioner
 * moves it by dragging; the choice is a device preference (like the sidebar
 * state), kept in localStorage and shared through a window event.
 */
export type HelpCorner = "br" | "bl" | "tr" | "tl";

const KEY = "ui.helpCorner";
const EVENT = "ui:help-corner";
const CORNERS: HelpCorner[] = ["br", "bl", "tr", "tl"];

let memory: HelpCorner = "br";

function subscribe(onChange: () => void) {
  window.addEventListener(EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

function read(): HelpCorner {
  try {
    const v = localStorage.getItem(KEY) as HelpCorner | null;
    return v && CORNERS.includes(v) ? v : memory;
  } catch {
    return memory;
  }
}

export function useHelpCorner() {
  const corner = useSyncExternalStore(subscribe, read, () => "br" as HelpCorner);
  const setCorner = useCallback((next: HelpCorner) => {
    memory = next;
    try {
      localStorage.setItem(KEY, next);
    } catch {
      /* blocked: kept in memory for this visit */
    }
    window.dispatchEvent(new Event(EVENT));
  }, []);
  return [corner, setCorner] as const;
}
