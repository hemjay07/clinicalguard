// Two versions of the same work: nothing is deleted or written over until the
// doctor picks. Drives the real page through testHarness.ts.

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const env = vi.hoisted(() => {
  const map = new Map<string, string>();
  const g = globalThis as any;
  g.localStorage = {
    get length() { return map.size; },
    key: (i: number) => [...map.keys()][i] ?? null,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => { map.set(k, String(v)); },
    removeItem: (k: string) => { map.delete(k); },
    clear: () => map.clear(),
  };
  g.sessionStorage = { getItem: () => null, setItem: () => {} };
  g.window = {
    setInterval: (f: () => void, ms: number) => g.setInterval(f, ms),
    clearInterval: (id: any) => g.clearInterval(id),
    addEventListener: () => {}, removeEventListener: () => {}, scrollTo: () => {}, confirm: () => true,
  };
  g.document = { title: "" };
  return { url: "", caseId: undefined as string | undefined, editCase: null as any, api: {} as any };
});

vi.mock("react", async () => {
  const actual = await vi.importActual<any>("react");
  const { hooks } = await import("./testHarness");
  return { ...actual, default: { ...actual, ...hooks }, ...hooks };
});
vi.mock("react-router-dom", () => ({
  Link: () => null,
  useNavigate: () => () => {},
  useParams: () => ({ caseId: env.caseId }),
  useSearchParams: () => [new URLSearchParams(env.url), () => {}],
}));
vi.mock("./api/client", () => ({ api: env.api, ApiError: class extends Error {} }));
vi.mock("./components/pageIndex", () => ({ usePageIndex: () => {} }));
vi.mock("./useFetch", () => ({
  useFetch: (_fn: unknown, deps: unknown[]) => ({
    data: typeof deps[0] === "number" ? env.editCase : null, error: null, loading: false,
  }),
}));
vi.mock("./AuthContext", () => ({ useAuth: () => ({ user: { id: 1, cadre: "x" }, refresh: async () => {} }) }));

const { mount, unmount, settle, propsWith } = await import("./testHarness");
const { Authoring } = await import("./pages/Authoring");
const { writeEditBuffer } = await import("./drafts");
const { EMPTY, toPayload } = await import("./caseForm");

const CONDITIONS = `conditions=${encodeURIComponent(JSON.stringify([{ condition_id: 1, subtype: null }]))}`;
const DRAFT = "22222222-2222-4222-8222-222222222222";

async function wait(ms = 0) {
  settle();
  await vi.advanceTimersByTimeAsync(ms);
  settle();
  await vi.advanceTimersByTimeAsync(0);
  settle();
}
const type = (query: string) => { propsWith("set").set({ query }); settle(); };
const stored = () => Array.from({ length: localStorage.length }, (_, i) => localStorage.getItem(localStorage.key(i)!)!).join("\n");

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  env.url = `${CONDITIONS}&draft=${DRAFT}`;
  env.caseId = undefined;
  env.editCase = null;
  env.api.listDrafts = async () => [];
});
afterEach(() => { unmount(); vi.useRealTimers(); });

const ONE = [{ condition_id: 1, subtype: null }];
const shown = () => propsWith("set")?.form;
const asked = () => propsWith("onFirst");

// A drafts server with drafts.py's version check.
function server(start: Record<string, { form_state: any; updated_at: string }> = {}) {
  const rows = { ...start };
  let v = 0;
  env.api.listDrafts = async () => Object.entries(rows).map(([id, r]) => ({ id, ...r }));
  env.api.saveDraft = async (id: string, body: any) => {
    const row = rows[id];
    if (row && "base_updated_at" in body && body.base_updated_at !== row.updated_at
      && JSON.stringify(body.form_state) !== JSON.stringify(row.form_state)) throw { detail: { conflict: row } };
    return (rows[id] = { form_state: body.form_state, updated_at: `saved-${++v}` });
  };
  const queries = () => Object.values(rows).map((r) => r.form_state.query).sort();
  return { rows, queries };
}

async function reachConflict() {
  const s = server({ [DRAFT]: { form_state: { query: "start" }, updated_at: "v0" } });
  mount(Authoring);
  await wait();
  await wait(1500);
  s.rows[DRAFT] = { form_state: { query: "laptop words" }, updated_at: "v-laptop" };
  type("phone words");
  await wait(1500);
  return s;
}

describe("a draft changed somewhere else", () => {
  it("asks, and saves nothing while it waits", async () => {
    const s = await reachConflict();
    expect(asked().first).toBe("Keep what I wrote here");
    await wait(30000);
    expect(s.queries()).toEqual(["laptop words"]);
    expect(stored()).toContain("phone words");
  });

  it("keeping mine leaves the other one in the unfinished cases", async () => {
    const s = await reachConflict();
    asked().onFirst();
    await wait();
    await wait(1500);
    expect(shown().query).toBe("phone words");
    expect(s.rows[DRAFT].form_state.query).toBe("phone words");
    expect(s.queries()).toEqual(["laptop words", "phone words"]);
  });

  it("keeping the other one leaves mine in the unfinished cases", async () => {
    const s = await reachConflict();
    asked().onSecond();
    await wait();
    await wait(1500);
    expect(shown().query).toBe("laptop words");
    expect(s.queries()).toEqual(["laptop words", "phone words"]);
  });

  it("changes nothing when the other copy cannot be stored", async () => {
    await reachConflict();
    env.api.saveDraft = async () => { throw new Error("offline"); };
    asked().onSecond();
    await wait();
    expect(asked().failed).toBe(true);
    expect(stored()).toContain("phone words");
  });

  it("asks again after a reload", async () => {
    await reachConflict();
    unmount();
    mount(Authoring);
    await wait();
    expect(asked()).not.toBeNull();
    expect(stored()).toContain("phone words");
  });
});

describe("our own save whose reply was lost", () => {
  it("is not treated as somebody else's", async () => {
    const s = server();
    const save = env.api.saveDraft;
    env.api.saveDraft = async (id: string, body: any) => { await save(id, body); throw new Error("reply lost"); };
    mount(Authoring);
    await wait();
    type("first");
    await wait(1500);
    env.api.saveDraft = save;
    type("first and second");
    await wait(1500);
    expect(asked()).toBeNull();
    expect(s.rows[DRAFT].form_state.query).toBe("first and second");
  });

  // Second by second: each retry is a render, then the save's own delay.
  const seconds = async (n: number) => { for (let i = 0; i < n; i++) await wait(1000); };

  // "first" lands with its reply lost; from then on nothing gets through.
  async function firstLandsThenNothing() {
    const s = server();
    const save = env.api.saveDraft;
    env.api.saveDraft = async (id: string, body: any) => { await save(id, body); throw new Error("reply lost"); };
    mount(Authoring);
    await wait();
    type("first");
    await wait(1500);
    let tries = 0;
    env.api.saveDraft = async () => { tries++; throw new Error("offline"); };
    return { s, tries: () => tries, back: () => { env.api.saveDraft = save; } };
  }

  it("nor after minutes of trying to send the next words", async () => {
    const { s, tries, back } = await firstLandsThenNothing();
    type("first and second");
    await seconds(120);
    expect(tries()).toBeGreaterThan(5);
    back();
    await seconds(20);
    expect(asked()).toBeNull();
    expect(s.rows[DRAFT].form_state.query).toBe("first and second");
  });

  it("nor after many pauses in typing with no signal", async () => {
    const { s, back } = await firstLandsThenNothing();
    vi.stubGlobal("navigator", { onLine: false });
    let text = "first";
    for (let i = 0; i < 7; i++) { text += ` and ${i}`; type(text); await wait(2000); }
    vi.unstubAllGlobals();
    back();
    await seconds(20);
    expect(asked()).toBeNull();
    expect(s.rows[DRAFT].form_state.query).toBe(text);
  });

  it("but another device's words are still asked about after all that", async () => {
    const { s, back } = await firstLandsThenNothing();
    type("first and second");
    await seconds(120);
    s.rows[DRAFT] = { form_state: { query: "first, then the laptop" }, updated_at: "v-laptop" };
    back();
    await seconds(20);
    expect(asked()).not.toBeNull();
    expect(s.rows[DRAFT].form_state.query).toBe("first, then the laptop");
    expect(stored()).toContain("first and second");
  });
});

describe("typing before a resumed draft has loaded", () => {
  async function typedBeforeLoad(patch: object) {
    let answer!: (rows: unknown[]) => void;
    server();
    env.api.listDrafts = () => new Promise((r) => { answer = r; });
    mount(Authoring);
    await wait();
    propsWith("set").set(patch);
    await wait();
    answer([{ id: DRAFT, form_state: { query: "saved scenario" }, updated_at: "v0" }]);
    await wait();
  }

  it("merges silently into fields the draft had left empty", async () => {
    await typedBeforeLoad({ primary: "malaria" });
    expect(asked()).toBeNull();
    expect(shown()).toMatchObject({ query: "saved scenario", primary: "malaria" });
  });

  it("asks before replacing words the draft already had", async () => {
    await typedBeforeLoad({ query: "new words" });
    expect(asked()).not.toBeNull();
    expect(stored()).toContain("new words");
  });

  it("survives leaving and coming back before it loads", async () => {
    env.api.listDrafts = () => new Promise(() => {});
    mount(Authoring);
    await wait();
    type("half a sentence");
    await wait();
    unmount();
    mount(Authoring);
    await wait();
    expect(shown().query).toBe("half a sentence");
  });
});

describe("unsubmitted edits to a case saved elsewhere", () => {
  async function ask() {
    env.url = "";
    env.caseId = "7";
    writeEditBuffer(7, { ...EMPTY, query: "phone edit" }, "v1");
    env.editCase = { id: 7, query: "laptop version", updated_at: "v2", author_user_id: 1, expected_response: { conditions: ONE } };
    mount(Authoring);
    await wait();
  }

  it("opens them when asked to", async () => {
    await ask();
    asked().onFirst();
    await wait();
    expect(shown().query).toBe("phone edit");
    expect(stored()).toContain("phone edit");
  });

  it("drops them only when told to", async () => {
    await ask();
    asked().onSecond();
    await wait();
    expect(shown().query).toBe("laptop version");
    expect(stored()).not.toContain("phone edit");
  });
});

describe("a note from the older form", () => {
  const sent = () => toPayload(shown(), []);

  it("in a draft is kept and shown, not put to the AI", async () => {
    server({ [DRAFT]: { form_state: { query: "q", query_scope: "old note" }, updated_at: "v0" } });
    mount(Authoring);
    await wait();
    expect(sent()).toMatchObject({ query_scope: "", earlier_note: "old note" });
  });

  it("in a submitted case is treated the same way", async () => {
    env.url = "";
    env.caseId = "7";
    env.editCase = { id: 7, updated_at: "v1", author_user_id: 1, expected_response: { query: "q", query_scope: "old note", conditions: ONE } };
    mount(Authoring);
    await wait();
    expect(sent()).toMatchObject({ query_scope: "", earlier_note: "old note" });
  });

  it("does not touch a question written in the new form", async () => {
    server({ [DRAFT]: { form_state: { query: "q", query_scope: "What next?", escalation_none_declared: false }, updated_at: "v0" } });
    mount(Authoring);
    await wait();
    expect(sent()).toMatchObject({ query_scope: "What next?", earlier_note: "" });
  });
});

describe("words lost before 26 December 2026", () => {
  it("an old phone tab, back online, overwrites newer text written on the laptop", async () => {
    let online = false;
    let server = { form_state: {} as any, updated_at: "" };
    // Refuses a save typed over an older version, as drafts.py does.
    env.api.saveDraft = async (_id: string, body: any) => {
      if (!online) throw new Error("offline");
      if (server.updated_at && body.base_updated_at !== server.updated_at) throw { detail: { conflict: server } };
      server = { form_state: body.form_state, updated_at: "v2" };
      return server;
    };
    mount(Authoring);
    await wait();
    type("short phone text");
    await wait(1500);
    server = { form_state: { query: "short phone text, then three paragraphs from the laptop" }, updated_at: "v1" };
    online = true;
    await wait(15000); // the retry fires with nobody touching the phone
    await wait(1500);
    expect(server.form_state.query).toContain("three paragraphs");
    expect(stored()).toContain("short phone text");
  });

  it("unsubmitted edits are deleted, unannounced, once the case was saved elsewhere", async () => {
    env.url = "";
    env.caseId = "7";
    writeEditBuffer(7, { ...EMPTY, query: "long unsubmitted phone edit" }, "2026-12-26T09:00:00Z");
    env.editCase = { id: 7, query: "laptop version", updated_at: "2026-12-26T11:00:00Z", author_user_id: 1, expected_response: {} };
    mount(Authoring);
    await wait();
    expect(stored()).toContain("long unsubmitted phone edit");
  });

  it("words typed into a resumed draft while the server wakes are not kept", async () => {
    env.api.listDrafts = () => new Promise(() => {});
    mount(Authoring);
    await wait();
    type("typed while the server wakes");
    await wait(5000);
    expect(stored()).toContain("typed while the server wakes");
  });
});
