"use client";
import { useEffect } from "react";

const KEYS = ["7", "8", "9", "⌫", "4", "5", "6", "C", "1", "2", "3", "OK", "0", "00", "."];
const NAMES: Record<string, string> = { "⌫": "Backspace", C: "Clear", OK: "Done", ".": "Decimal point" };

/** On-screen number pad. A keyboard's number keys work too while it is open. `typed`: Enter should finish the entry. */
export function Keypad({ onKey, decimal, typed }: { onKey: (key: string) => void; decimal: boolean; typed: boolean }) {
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (e.ctrlKey || e.metaKey || e.altKey || el.closest("input,select,textarea")) return;
      const key = /^\d$/.test(e.key) ? e.key : ({ ".": ".", ",": ".", Backspace: "⌫", Delete: "C", Escape: "OK", Enter: "OK" } as Record<string, string>)[e.key];
      if (!key) return;
      // before anything is typed, leave Enter alone so it still presses the focused button
      if (e.key === "Enter" && !typed && el.closest("button,a")) return;
      e.preventDefault();
      onKey(key);
    };
    window.addEventListener("keydown", down);
    return () => window.removeEventListener("keydown", down);
  });

  return (
    <div className="keypad" role="group" aria-label="Number pad">
      {KEYS.map((k) => (
        <button key={k} type="button" aria-label={NAMES[k]} className={k === "OK" ? "ok" : undefined} disabled={k === "." && !decimal} onClick={() => onKey(k)}>{k}</button>
      ))}
    </div>
  );
}
