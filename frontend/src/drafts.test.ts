import { describe, it, expect, beforeEach } from "vitest";

// A localStorage good enough for the buffer, since the suite runs without a
// DOM (vite.config.ts: environment "node").
class MemoryStorage {
  private map = new Map<string, string>();
  get length() { return this.map.size; }
  key(i: number) { return [...this.map.keys()][i] ?? null; }
  getItem(k: string) { return this.map.has(k) ? this.map.get(k)! : null; }
  setItem(k: string, v: string) { this.map.set(k, String(v)); }
  removeItem(k: string) { this.map.delete(k); }
  clear() { this.map.clear(); }
}
(globalThis as any).localStorage = new MemoryStorage();

const { resumeFailed, writeEditBuffer, readEditBuffer, dropEditBuffer } = await import("./drafts");
const { EMPTY } = await import("./caseForm");

beforeEach(() => { localStorage.clear(); });

// Regression (26 Dec 2026): tapping Continue on a draft when the drafts fetch
// failed opened an empty form under that draft's id, and the first word typed
// was autosaved over the whole draft 1.5 s later.
describe("resumeFailed", () => {
  it("refuses to open a draft it could not read and has no local copy of", () => {
    expect(resumeFailed({ resuming: true, listFailed: true, hasBuffer: false })).toBe(true);
  });

  it("opens it when this device still holds a buffer", () => {
    expect(resumeFailed({ resuming: true, listFailed: true, hasBuffer: true })).toBe(false);
  });

  it("does not block a new case, which has nothing to lose", () => {
    expect(resumeFailed({ resuming: false, listFailed: true, hasBuffer: false })).toBe(false);
  });

  it("does not block when the fetch worked and the draft is simply empty", () => {
    expect(resumeFailed({ resuming: true, listFailed: false, hasBuffer: false })).toBe(false);
  });
});

// Regression (26 Dec 2026): edits to a submitted case were held in memory
// only, so a reload or a closed tab threw them away.
describe("the edit buffer", () => {
  const base = "2026-12-26T09:00:00Z";
  const edited = { ...EMPTY, query: "Child with severe malaria" };

  it("gives the edits back for the same version of the case", () => {
    writeEditBuffer(7, edited, base);
    expect(readEditBuffer(7, base)?.query).toBe("Child with severe malaria");
  });

  it("does not lay edits over a case the server has since moved past", () => {
    writeEditBuffer(7, edited, base);
    expect(readEditBuffer(7, "2026-12-26T11:30:00Z")).toBeNull();
  });

  it("keeps each case's edits apart", () => {
    writeEditBuffer(7, edited, base);
    expect(readEditBuffer(8, base)).toBeNull();
  });

  it("is dropped once the edits are submitted", () => {
    writeEditBuffer(7, edited, base);
    dropEditBuffer(7);
    expect(readEditBuffer(7, base)).toBeNull();
  });

  it("returns nothing when there is no buffer at all", () => {
    expect(readEditBuffer(7, base)).toBeNull();
  });
});
