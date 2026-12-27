// The thank-you page after Submit. The case is in; the page then loads a copy
// of it to show underneath. On a weak network that load fails, and the browser's
// own error ("Failed to fetch") used to sit in a red box under "Thank you. Your
// case is submitted." Drives the real page through testHarness.ts.

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const env = vi.hoisted(() => {
  const g = globalThis as any;
  g.window = g.window ?? {};
  return { state: null as any, fetch: { data: null as any, error: null as string | null, loading: false }, loads: [] as unknown[][] };
});

vi.mock("react", async () => {
  const actual = await vi.importActual<any>("react");
  const { hooks } = await import("./testHarness");
  return { ...actual, default: { ...actual, ...hooks }, ...hooks };
});
vi.mock("react-router-dom", () => ({
  Link: () => null,
  useParams: () => ({ caseId: "7" }),
  useLocation: () => ({ state: env.state }),
}));
vi.mock("./api/client", () => ({ api: {} }));
vi.mock("./useFetch", () => ({
  useFetch: (_fn: unknown, deps: unknown[]) => {
    if (!env.loads.some((d) => JSON.stringify(d) === JSON.stringify(deps))) env.loads.push(deps);
    return env.fetch;
  },
}));
vi.mock("./AuthContext", () => ({ useAuth: () => ({ user: { id: 1, cadre: "x" }, refresh: async () => {} }) }));
vi.mock("./components/FeedbackNote", () => ({ ExitFeedback: () => null }));

const { mount, unmount, settle, lastTree } = await import("./testHarness");
const { CaseDetail } = await import("./pages/CaseDetail");
const { ErrorBox } = await import("./components/ui");

const words = (n: any): string =>
  typeof n === "string" ? n : Array.isArray(n) ? n.map(words).join(" ") : n && typeof n === "object" ? words(n.props?.children) : "";
// The red boxes on the page, by their message.
const redBoxes = (n: any): string[] =>
  !n || typeof n !== "object" ? [] : Array.isArray(n) ? n.flatMap(redBoxes)
    : [...(n.type === ErrorBox ? [n.props.message] : []), ...redBoxes(n.props?.children)];
async function wait(ms: number) { settle(); await vi.advanceTimersByTimeAsync(ms); settle(); }

beforeEach(() => {
  vi.useFakeTimers();
  env.state = { submitted: true, warnings: [] };
  env.fetch = { data: null, error: "Failed to fetch", loading: false };
  env.loads = [];
});
afterEach(() => { unmount(); vi.useRealTimers(); });

describe("the thank-you page when the copy of the case does not load", () => {
  it("shows no red error under the thank-you", () => {
    mount(CaseDetail);
    expect(words(lastTree())).toContain("Thank you. Your case is submitted.");
    expect(redBoxes(lastTree())).toEqual([]);
  });

  it("asks for the copy again by itself, a few times and no more", async () => {
    mount(CaseDetail);
    expect(env.loads.length).toBe(1);
    await wait(5000);
    expect(env.loads.length).toBe(2);
    for (let i = 0; i < 12; i++) await wait(5000);
    expect(env.loads.length).toBe(4);
    expect(redBoxes(lastTree())).toEqual([]);
  });

  it("stops asking once the doctor has left the page", async () => {
    mount(CaseDetail);
    await wait(2000);
    unmount();
    await vi.advanceTimersByTimeAsync(60000);
    expect(env.loads.length).toBe(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("still shows the error on a case opened from the list", () => {
    env.state = null;
    mount(CaseDetail);
    expect(redBoxes(lastTree())).toEqual(["Failed to fetch"]);
  });
});
