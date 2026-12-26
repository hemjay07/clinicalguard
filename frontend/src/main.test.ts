// A tab left open across a deploy: the page files it would load next are gone.
// Vite reports that as "vite:preloadError" on the window.

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

vi.mock("react-dom/client", () => ({ default: { createRoot: () => ({ render: () => {} }) } }));
vi.mock("./App", () => ({ default: () => null }));
vi.mock("./index.css", () => ({}));

let session: Map<string, string>;
let blocked: boolean;
let reloads: number;
let handlers: Record<string, () => void>;

// The page loads, or loads again after a reload: what the tab stored is kept.
async function load() {
  handlers = {};
  vi.resetModules();
  await import("./main");
}
const pageFileMissing = () => handlers["vite:preloadError"]?.();

beforeEach(() => {
  vi.useFakeTimers({ now: Date.parse("2026-12-26T09:00:00Z") });
  session = new Map();
  blocked = false;
  reloads = 0;
  vi.stubGlobal("document", { getElementById: () => ({}) });
  vi.stubGlobal("sessionStorage", {
    getItem: (k: string) => { if (blocked) throw new Error("SecurityError"); return session.get(k) ?? null; },
    setItem: (k: string, v: string) => { if (blocked) throw new Error("SecurityError"); session.set(k, v); },
  });
  vi.stubGlobal("window", {
    addEventListener: (name: string, f: () => void) => { handlers[name] = f; },
    location: { reload: () => { reloads++; } },
  });
});
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

describe("a page file that is gone after a deploy", () => {
  it("loads the new site at the same address", async () => {
    await load();
    pageFileMissing();
    expect(reloads).toBe(1);
  });

  it("does so again at the next deploy", async () => {
    await load();
    pageFileMissing();
    await load();
    vi.advanceTimersByTime(10 * 60_000);
    pageFileMissing();
    expect(reloads).toBe(2);
  });

  it("does not go round and round when the file stays missing, even on a phone that takes 30 seconds to load", async () => {
    await load();
    for (let i = 0; i < 6; i++) {
      pageFileMissing();
      await load();
      vi.advanceTimersByTime(30_000);
    }
    expect(reloads).toBe(1);
  });

  it("does not reload at all when the browser will not remember that it did", async () => {
    blocked = true;
    await load();
    pageFileMissing();
    expect(reloads).toBe(0);
  });
});
