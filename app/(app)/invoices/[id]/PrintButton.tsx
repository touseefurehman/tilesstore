"use client";
export function PrintButton() {
  return <button className="btn sm" onClick={() => window.print()}>Print / Save PDF</button>;
}
