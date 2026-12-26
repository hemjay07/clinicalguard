// Ways a doctor could still lose writing on the authoring page. Drives the real
// component's effects through testHarness.ts (no DOM in this suite).

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const env = vi.hoisted(() => {
  const map = new Map<string, string>();
  const storage = {
    full: false,
    get length() { return map.size; },
    key: (i: number) => [...map.keys()][i] ?? null,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => { if (storage.full) throw new Error("QuotaExceededError"); map.set(k, String(v)); },
    removeItem: (k: string) => { map.delete(k); },
    clear: () => map.clear(),
  };
  const g = globalThis as any;
  g.localStorage = storage;
  g.sessionStorage = { getItem: () => null, setItem: () => {} };
  g.window = {
    setInterval: (f: () => void, ms: number) => g.setInterval(f, ms),
    clearInterval: (id: any) => g.clearInterval(id),
    addEventListener: () => {}, removeEventListener: () => {}, scrollTo: () => {}, confirm: () => true,
  };
  g.document = { title: "" };
  return { storage, user: { id: 1, cadre: "x" } as any, url: "", calls: [] as any[], api: {} as any };
});

vi.mock("react", async () => {
  const actual = await vi.importActual<any>("react");
  const { hooks } = await import("./testHarness");
  return { ...actual, default: { ...actual, ...hooks }, ...hooks };
});
vi.mock("react-router-dom", () => ({
  Link: () => null,
  useNavigate: () => () => {},
  useParams: () => ({}),
  useSearchParams: () => [new URLSearchParams(env.url), () => {}],
}));
vi.mock("./api/client", () => ({ api: env.api, ApiError: class extends Error {} }));
vi.mock("./components/pageIndex", () => ({ usePageIndex: () => {} }));
vi.mock("./useFetch", () => ({ useFetch: () => ({ data: null, error: null, loading: false }) }));
vi.mock("./AuthContext", () => ({ useAuth: () => ({ user: env.user, refresh: async () => {} }) }));

const { mount, unmount, settle, propsWith, lastTree } = await import("./testHarness");
const { Authoring } = await import("./pages/Authoring");

const CONDITIONS = `conditions=${encodeURIComponent(JSON.stringify([{ condition_id: 1, subtype: null }]))}`;
const DRAFT = "11111111-1111-4111-8111-111111111111";

function deferred() {
  let resolve!: (v: any) => void, reject!: (e: any) => void;
  const promise = new Promise((a, b) => { resolve = a; reject = b; });
  return { promise, resolve, reject };
}

async function wait(ms = 0) {
  settle();
  await vi.advanceTimersByTimeAsync(ms);
  settle();
  await vi.advanceTimersByTimeAsync(0);
  settle();
}

const form = () => propsWith("set").form;
const type = async (query: string) => { propsWith("set").set({ query }); settle(); };
const stored = () => Array.from({ length: env.storage.length }, (_, i) => env.storage.getItem(env.storage.key(i)!)!).join("\n");
const header = () => propsWith("title").title as string;
const ok = () => ({ updated_at: new Date().toISOString() });

beforeEach(() => {
  vi.useFakeTimers();
  env.storage.clear();
  env.storage.full = false;
  env.user = { id: 1, cadre: "x" };
  env.url = `${CONDITIONS}&draft=${DRAFT}`;
  env.calls = [];
  env.api.listDrafts = async () => [];
  env.api.deleteDraft = async () => {};
  env.api.saveDraft = (_id: string, body: any) => {
    const d = deferred();
    env.calls.push({ query: body.form_state.query, ...d });
    return d.promise;
  };
});
afterEach(() => { unmount(); vi.useRealTimers(); });

describe("a slow save", () => {
  it("does not throw away the copy of words typed after it was sent", async () => {
    mount(Authoring);
    await wait();
    await type("first");
    await wait(1500);
    await type("first and second");
    env.calls[0].resolve(ok());
    await wait(); // the tab dies here, before the next save is sent
    expect(stored()).toContain("first and second");
  });

  it("is never overtaken by a newer one", async () => {
    mount(Authoring);
    await wait();
    await type("first");
    await wait(1500);
    await type("first and second");
    await wait(1500);
    expect(env.calls.map((c) => c.query)).toEqual(["first"]);
    env.calls[0].resolve(ok());
    await wait();
    expect(env.calls.map((c) => c.query)).toEqual(["first", "first and second"]);
  });

  it("does not bring back a draft the doctor discarded", async () => {
    const order: string[] = [];
    env.api.deleteDraft = async () => { order.push("delete"); };
    env.api.listDrafts = async () => [{ id: DRAFT, form_state: { query: "old" }, updated_at: new Date().toISOString() }];
    mount(Authoring);
    await wait();
    await wait(1500);
    env.calls[0].promise.then(() => order.push("save landed"));
    const discard = findDiscard();
    discard();
    await wait();
    env.calls[0].resolve(ok());
    await wait();
    expect(order).toEqual(["save landed", "delete"]);
  });
});

// The "discard and start fresh" button in the header.
function findDiscard(): () => void {
  const walk = (n: any): any => {
    if (!n || typeof n !== "object") return null;
    if (Array.isArray(n)) { for (const c of n) { const h = walk(c); if (h) return h; } return null; }
    if (n.type === "button" && n.props.children === "discard and start fresh") return n.props.onClick;
    return walk(n.props?.children);
  };
  return walk(lastTree());
}

describe("a second doctor on the same phone", () => {
  it("does not see, or destroy, the first doctor's unsent words", async () => {
    env.api.saveDraft = async () => { throw new Error("offline"); };
    mount(Authoring);
    await wait();
    await type("Doctor one's patient");
    await wait(1500);
    unmount();

    env.user = { id: 2, cadre: "x" };
    mount(Authoring);
    await wait();
    expect(form().query).toBe("");
    expect(stored()).toContain("Doctor one's patient");
  });
});

describe("full storage", () => {
  it("is not reported as saved on this device", async () => {
    env.storage.full = true;
    env.api.saveDraft = async () => { throw new Error("offline"); };
    mount(Authoring);
    await wait();
    await type("first");
    await wait(1500);
    expect(header()).not.toContain("On this device only");
    expect(header()).not.toContain("A copy is on this device");
    expect(header()).toContain("Keep this page open");
  });
});

describe("a slow first load", () => {
  it("keeps a copy of a new case typed before the drafts list answers", async () => {
    env.url = CONDITIONS;
    env.api.listDrafts = () => new Promise(() => {});
    mount(Authoring);
    await wait();
    await type("typed while the server wakes");
    await wait(2000);
    expect(stored()).toContain("typed while the server wakes");
  });
});
