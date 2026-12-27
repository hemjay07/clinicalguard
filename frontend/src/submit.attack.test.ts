// Ways the repairs of 26 December 2026 could themselves lose or double a
// doctor's work: old tabs, submits, two tabs, a shared phone, a blocked store.
// Drives the real pages through testHarness.ts.

import { readFileSync } from "node:fs";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const env = vi.hoisted(() => {
  const map = new Map<string, string>();
  const storage = {
    full: false, blocked: false, quota: Infinity,
    get length() { return map.size; },
    key: (i: number) => [...map.keys()][i] ?? null,
    getItem: (k: string) => { if (storage.blocked) throw new Error("SecurityError"); return map.get(k) ?? null; },
    setItem: (k: string, v: string) => {
      const used = [...map].reduce((n, [a, b]) => n + (a === k ? 0 : b.length), 0);
      if (storage.full || storage.blocked || used + v.length > storage.quota) throw new Error("QuotaExceededError");
      map.set(k, String(v));
    },
    removeItem: (k: string) => { if (storage.blocked) throw new Error("SecurityError"); map.delete(k); },
    clear: () => map.clear(),
  };
  const g = globalThis as any;
  g.localStorage = storage;
  g.sessionStorage = {
    getItem: () => { if (storage.blocked) throw new Error("SecurityError"); return null; },
    setItem: () => { if (storage.blocked) throw new Error("SecurityError"); },
  };
  g.window = {
    setInterval: (f: () => void, ms: number) => g.setInterval(f, ms),
    clearInterval: (id: any) => g.clearInterval(id),
    addEventListener: () => {}, removeEventListener: () => {}, scrollTo: () => {}, confirm: () => true,
  };
  g.document = { title: "" };
  return { storage, map, url: "", caseId: undefined as string | undefined, editCase: null as any, api: {} as any, went: [] as string[] };
});

vi.mock("react", async () => {
  const actual = await vi.importActual<any>("react");
  const { hooks } = await import("./testHarness");
  return { ...actual, default: { ...actual, ...hooks }, ...hooks };
});
vi.mock("react-router-dom", () => ({
  Link: () => null,
  useNavigate: () => (to: string) => { env.went.push(to); },
  useParams: () => ({ caseId: env.caseId }),
  useSearchParams: () => {
    const now = new URLSearchParams(env.url);
    return [now, (next: any) => { env.url = String(typeof next === "function" ? next(now) : next); }];
  },
}));
vi.mock("./api/client", () => ({ api: env.api, ApiError: class extends Error {} }));
vi.mock("./components/pageIndex", () => ({ usePageIndex: () => {} }));
vi.mock("./useFetch", () => ({
  useFetch: (_fn: unknown, deps: unknown[]) => ({
    data: typeof deps[0] === "number" ? env.editCase : null, error: null, loading: false,
  }),
}));
vi.mock("./AuthContext", () => ({ useAuth: () => ({ user: { id: 1, cadre: "x" }, refresh: async () => {} }) }));

const { mount, unmount, settle, propsWith, lastTree } = await import("./testHarness");
const { Authoring } = await import("./pages/Authoring");
const { ConditionPicker } = await import("./pages/ConditionPicker");
const { writeBuffer, writeEditBuffer, migrateLegacyDrafts } = await import("./drafts");
const { EMPTY, submitHeading } = await import("./caseForm");

const ONE = [{ condition_id: 1, subtype: null }];
const CONDITIONS = `conditions=${encodeURIComponent(JSON.stringify(ONE))}`;
const DRAFT = "33333333-3333-4333-8333-333333333333";
// Every required answer given, so Submit goes through.
const READY = {
  ...EMPTY, query_scope: "What next?", escalation_none_declared: true,
  safety_none_declared: true, guideline_provenance: "nstg_only",
};

async function wait(ms = 0) {
  settle();
  await vi.advanceTimersByTimeAsync(ms);
  settle();
  await vi.advanceTimersByTimeAsync(0);
  settle();
}
function deferred() {
  let resolve!: (v?: any) => void, reject!: (e: any) => void;
  const promise = new Promise((a, b) => { resolve = a; reject = b; });
  return { promise, resolve, reject };
}
const type = (query: string) => { propsWith("set").set({ query }); settle(); };
// Open the page, and let the save that follows every load go out.
const open = async () => { mount(Authoring); await wait(); await wait(1500); };
const pressSubmit = () => propsWith("onSubmit").onSubmit();
const shown = () => propsWith("set")?.form;
const asked = () => propsWith("onFirst");
const stored = () => [...env.map.values()].join("\n");
const refused = (status: number, detail?: unknown) => Object.assign(new Error(`Request failed (${status})`), { status, detail });

// The drafts and cases server, with the version checks of drafts.py and
// eval_cases.py. A request that names no version is taken as before.
function server(query?: string) {
  const rows: Record<string, { form_state: any; updated_at: string }> = {};
  if (query !== undefined) rows[DRAFT] = { form_state: { ...READY, query }, updated_at: "v0" };
  const cases: string[] = [];
  let v = 0;
  const api = env.api;
  api.listDrafts = async () => Object.entries(rows).map(([id, r]) => ({ id, condition_ids: ONE, screen_id: null, ...r }));
  api.saveDraft = async (id: string, body: any) => {
    const row = rows[id];
    if (row && "base_updated_at" in body && body.base_updated_at !== row.updated_at
      && JSON.stringify(body.form_state) !== JSON.stringify(row.form_state)) throw refused(409, { conflict: row });
    return (rows[id] = { form_state: body.form_state, updated_at: `saved-${++v}` });
  };
  api.deleteDraft = async (id: string, base?: string | null) => {
    if (rows[id] && base != null && base !== rows[id].updated_at) throw refused(409, { conflict: rows[id] });
    delete rows[id];
  };
  api.createEvalCase = async (body: any) => {
    const row = rows[body.draft_id];
    if (row && "draft_updated_at" in body && body.draft_updated_at !== row.updated_at) throw refused(409, { conflict: row });
    if (!cases.includes(body.query)) cases.push(body.query);
    delete rows[body.draft_id];
    return { id: cases.indexOf(body.query) + 1, warnings: [] };
  };
  return { rows, cases, laptop: (words: string) => { rows[DRAFT] = { form_state: { ...READY, query: words }, updated_at: "v-laptop" }; } };
}

beforeEach(() => {
  vi.useFakeTimers();
  env.storage.clear();
  Object.assign(env.storage, { full: false, blocked: false, quota: Infinity });
  env.url = `${CONDITIONS}&draft=${DRAFT}`;
  env.caseId = undefined;
  env.editCase = null;
  env.went = [];
});
afterEach(() => { unmount(); vi.useRealTimers(); });

describe("submitting a new case from an old tab", () => {
  it("does not file the old words or remove the newer draft; it asks", async () => {
    const s = server("phone words");
    await open();
    s.laptop("phone words, then three paragraphs from the laptop");
    pressSubmit();
    await wait();
    expect(s.cases).toEqual([]);
    expect(s.rows[DRAFT].form_state.query).toContain("three paragraphs");
    expect(asked().first).toBe("Keep what I wrote here");

    asked().onSecond();
    await wait(1500);
    pressSubmit();
    await wait();
    expect(s.cases).toEqual(["phone words, then three paragraphs from the laptop"]);
  });
});

describe("submitting an edit from an old tab", () => {
  function opened() {
    env.url = "";
    env.caseId = "7";
    const detail = (query: string, updated_at: string) => ({
      id: 7, query, updated_at, author_user_id: 1, guideline_provenance: "nstg_only",
      expected_response: { ask: "What next?", query, query_scope: "What next?", conditions: ONE, escalation_none_declared: true, required_safety_flags: { none_declared: true } },
    });
    const s = { now: detail("as submitted", "v1") };
    env.editCase = s.now;
    env.api.updateEvalCase = async (_id: number, body: any) => {
      if ("base_updated_at" in body && body.base_updated_at !== s.now.updated_at) throw refused(409, { conflict: s.now });
      s.now = detail(body.query, "v3");
      return { id: 7, warnings: [] };
    };
    return { s, laptop: () => { s.now = detail("laptop version", "v2"); } };
  }

  it.each([["", false], [", even with storage full", true]])("does not write over the newer case%s", async (_n, full) => {
    const { s, laptop } = opened();
    mount(Authoring);
    await wait();
    env.storage.full = full;
    type("phone edit");
    laptop();
    pressSubmit();
    await wait();
    expect(s.now.query).toBe("laptop version");
    expect(asked().first).toBe("Open my changes");
    if (!full) expect(stored()).toContain("phone edit");

    asked().onFirst();
    await wait();
    expect(shown().query).toBe("phone edit");
    pressSubmit();
    await wait();
    expect(s.now.query).toBe("phone edit");
  });

  it("does not delete edits another tab still holds", async () => {
    const { s } = opened();
    mount(Authoring);
    await wait();
    type("this tab");
    writeEditBuffer(7, { ...READY, query: "the other tab" }, "v1");
    pressSubmit();
    await wait();
    expect(s.now.query).toBe("this tab");
    expect(stored()).toContain("the other tab");
  });
});

describe("what is said above a submit that did not go through", () => {
  const heading = () => submitHeading(propsWith("onSubmit").issues);

  it("an edited case with no answer is told its changes may already be in", async () => {
    env.url = "";
    env.caseId = "7";
    env.editCase = {
      id: 7, query: "as submitted", updated_at: "v1", author_user_id: 1, guideline_provenance: "nstg_only",
      expected_response: { ask: "What next?", query: "as submitted", query_scope: "What next?", conditions: ONE, escalation_none_declared: true, required_safety_flags: { none_declared: true } },
    };
    env.api.updateEvalCase = async () => { throw new Error("Failed to fetch"); };
    mount(Authoring);
    await wait();
    type("changed");
    pressSubmit();
    await wait();
    expect(heading()).toBe("Submit did not finish:");
    expect(propsWith("onSubmit").issues[0].message).toBe("No answer came back. Your changes may already be in. Press Submit again.");
  });

  it("a real refusal still says the submission failed", async () => {
    server("words");
    env.api.createEvalCase = async () => { throw refused(422, { errors: ["A reason."] }); };
    await open();
    pressSubmit();
    await wait();
    expect(propsWith("onSubmit").issues).toHaveLength(1);
    expect(heading()).toBe("Submission failed:");
  });

  it("both forms use that heading", () => {
    for (const f of ["components/GuidedFlow", "pages/Authoring"]) {
      const text = readFileSync(`src/${f}.tsx`, "utf8");
      expect(text).toContain("{submitHeading(serverErrors)}");
      expect(text).not.toContain("Submission failed:");
    }
  });
});

describe("the word Saved", () => {
  // The header line, wherever it is in the page.
  const words = (n: any): string =>
    n == null || typeof n === "boolean" ? "" : typeof n !== "object" ? String(n)
      : Array.isArray(n) ? n.map(words).join(" ") : `${n.props?.title ?? ""} ${words(n.props?.children)}`;

  it("goes while newer words are on their way, and comes back when the account has them", async () => {
    server("words");
    await open();
    expect(words(lastTree())).toMatch(/\bSaved\b/);
    const reply = deferred();
    env.api.saveDraft = () => reply.promise;
    type("words and more");
    expect(words(lastTree())).not.toMatch(/\bSaved\b/);
    expect(words(lastTree())).toContain("Not yet saved");
    await wait(30000);
    expect(words(lastTree())).not.toMatch(/\bSaved\b/);
    reply.resolve({ updated_at: "later" });
    await wait();
    expect(words(lastTree())).toMatch(/\bSaved\b/);
  });
});

describe("while a submit is on its way", () => {
  // Whether the form can be typed into: a disabled fieldset around it stops that.
  function editable(node: any, off = false): boolean | null {
    if (!node || typeof node !== "object") return null;
    if (Array.isArray(node)) { for (const c of node) { const r = editable(c, off); if (r !== null) return r; } return null; }
    if (node.props && "set" in node.props) return !off;
    return editable(node.props?.children ?? null, off || (node.type === "fieldset" && !!node.props.disabled));
  }

  it("takes no typing that the success page would throw away, and takes it again after a failure", async () => {
    server("words");
    const reply = deferred();
    env.api.createEvalCase = () => reply.promise;
    await open();
    expect(editable(lastTree())).toBe(true);
    pressSubmit();
    await wait();
    expect(editable(lastTree())).toBe(false);
    reply.reject(new Error("Failed to fetch"));
    await wait();
    expect(editable(lastTree())).toBe(true);
    expect(shown().query).toBe("words");
  });

  it("waits for the save in flight, and sends the words that were waiting behind it if it fails", async () => {
    const s = server("words");
    const order: string[] = [];
    const first = deferred();
    const save = env.api.saveDraft;
    env.api.saveDraft = async (id: string, body: any) => {
      order.push(`save ${body.form_state.query}`);
      if (order.length === 1) await first.promise;
      return save(id, body);
    };
    env.api.createEvalCase = async () => { order.push("submit"); throw new Error("Failed to fetch"); };
    await open();
    type("words and more");
    await wait(1500);
    pressSubmit();
    await wait();
    expect(order).toEqual(["save words"]);
    first.resolve();
    await wait();
    expect(order).toEqual(["save words", "submit"]);
    await wait(1500);
    expect(s.rows[DRAFT].form_state.query).toBe("words and more");
  });

  it("does not bring the draft back once the case is in", async () => {
    const s = server("words");
    await open();
    type("words, finished"); // the autosave for this is still 1.5 s away
    pressSubmit();
    await wait();
    expect(s.cases).toEqual(["words, finished"]);
    await wait(20000);
    expect(s.rows).toEqual({});
  });

  it("sends one case for a double tap", async () => {
    server("words");
    const sent: string[] = [];
    env.api.createEvalCase = async (b: any) => { sent.push(b.query); return { id: 1, warnings: [] }; };
    await open();
    const { onSubmit } = propsWith("onSubmit");
    onSubmit();
    onSubmit();
    await wait();
    expect(sent).toHaveLength(1);
  });
});

describe("a submit that reached the server, but whose reply was lost", () => {
  // Second by second: each retry is a render, then the save's own delay.
  const seconds = async (n: number) => { for (let k = 0; k < n; k++) await wait(1000); };
  async function replyLost() {
    const s = server("words");
    const create = env.api.createEvalCase;
    const sent: any[] = [];
    env.api.createEvalCase = async (b: any) => { sent.push(b); await create(b); throw new Error("Failed to fetch"); };
    env.url += "&screen=3.2"; // Submit is on the review screen
    await open();
    pressSubmit();
    await wait();
    expect(s.cases).toEqual(["words"]);
    return { s, sent, answered: () => { env.api.createEvalCase = async (b: any) => { sent.push(b); return create(b); }; } };
  }

  it("does not come back as an unfinished case", async () => {
    const { s } = await replyLost();
    await seconds(20);
    expect(Object.keys(s.rows)).toEqual([]);
    expect(env.map.size).toBe(0); // nor from this browser's own copy
  });

  it("tells the doctor the case may be in", async () => {
    await replyLost();
    const { issues } = propsWith("onSubmit");
    expect(issues[0].message).toBe("No answer came back. Your case may already be in. Press Submit again before you change anything: it will not be filed twice.");
    expect(submitHeading(issues)).toBe("Submit did not finish:");
  });

  it("nor when the doctor looks at another screen without changing a word", async () => {
    const { s } = await replyLost();
    env.url = env.url.replace("screen=3.2", "screen=1.1");
    propsWith("set").set({});
    await seconds(20);
    expect(Object.keys(s.rows)).toEqual([]);
  });

  it("pressed again unchanged, sends exactly the same case", async () => {
    const { s, sent, answered } = await replyLost();
    await seconds(20);
    answered();
    pressSubmit();
    await wait();
    expect(sent).toHaveLength(2);
    expect(sent[1]).toEqual(sent[0]);
    expect(s.cases).toEqual(["words"]);
    expect(env.went).toEqual(["/cases/1"]);
  });

  it("typed again word for word after being discarded, is saved", async () => {
    const s = server("words");
    env.api.createEvalCase = async () => { throw new Error("Failed to fetch"); };
    await open();
    const form = shown();
    pressSubmit();
    await wait();
    const find = (n: any): any => {
      if (!n || typeof n !== "object") return null;
      if (Array.isArray(n)) { for (const c of n) { const h = find(c); if (h) return h; } return null; }
      return n.props?.children === "discard and start fresh" ? n.props.onClick : find(n.props?.children);
    };
    find(lastTree())();
    await seconds(3);
    expect(s.rows).toEqual({});
    propsWith("set").set(form);
    await seconds(3);
    expect(s.rows[DRAFT]?.form_state.query).toBe("words");
  });

  it("still saves words changed afterwards", async () => {
    const { s } = await replyLost();
    type("words, corrected");
    await wait(1500);
    expect(s.rows[DRAFT].form_state.query).toBe("words, corrected");
  });

  it("and after a save that may have landed, still puts the words on screen on the account", async () => {
    const s = server("words");
    await open();
    const save = env.api.saveDraft;
    env.api.saveDraft = async (id: string, body: any) => { await save(id, body); throw new Error("reply lost"); };
    type("words, half a thought");
    await wait(1500);
    env.api.saveDraft = save;
    env.api.createEvalCase = async () => { throw new Error("Failed to fetch"); };
    type("words"); // back to what the server last confirmed, not to what it holds
    pressSubmit();
    await wait();
    await wait(1500);
    expect(s.rows[DRAFT].form_state.query).toBe("words");
  });
});

describe("two tabs on one draft share one local copy", () => {
  const otherTab = (query: string) => writeBuffer(DRAFT, { ...READY, query }, "1.2", 1, "v0", []);

  it("typing here does not write over what the other tab has not sent", async () => {
    server("start");
    await open();
    env.api.saveDraft = async () => { throw new Error("offline"); };
    otherTab("typed in the other tab");
    type("typed here");
    await wait(40000);
    expect(stored()).toContain("typed in the other tab");
    expect(stored()).toContain("typed here");

    // The same words in both tabs are one case, not two.
    const copies = env.map.size;
    otherTab("the same words");
    type("the same words");
    expect(env.map.size).toBe(copies);
  });

  it("a save from here does not delete what the other tab has not sent", async () => {
    server("start");
    await open();
    type("typed here");
    otherTab("typed in the other tab");
    await wait(1500);
    expect(stored()).toContain("typed in the other tab");
  });
});

describe("a case the server never took", () => {
  it("is in the unfinished list after the session ends and the doctor signs in again", async () => {
    for (const k of ["listDrafts", "saveDraft"]) env.api[k] = async () => { throw refused(401); };
    env.url = CONDITIONS;
    mount(Authoring);
    await wait();
    type("written while the session had ended");
    await wait(1500);
    unmount();

    server();
    mount(ConditionPicker);
    await wait();
    const { drafts } = propsWith("drafts");
    expect(drafts.map((d: any) => d.state.query)).toEqual(["written while the session had ended"]);
    expect(drafts[0].refs).toEqual(ONE);
    expect(env.url).toContain(drafts[0].id); // the same id the page was using
  });
});

describe("a draft with newer words on this device only", () => {
  it("is listed with those words, the ones Continue opens", async () => {
    server("old words");
    writeBuffer(DRAFT, { ...READY, query: "old words, and more" }, "1.2", 1, "v0", [], ONE);
    mount(ConditionPicker);
    await wait();
    expect(propsWith("drafts").drafts.map((d: any) => d.state.query)).toEqual(["old words, and more"]);
  });

  it("but not once the draft has been saved elsewhere since", async () => {
    const s = server("old words");
    writeBuffer(DRAFT, { ...READY, query: "old words, and more" }, "1.2", 1, "v0", [], ONE);
    s.laptop("newer words");
    mount(ConditionPicker);
    await wait();
    expect(propsWith("drafts").drafts[0].state.query).toBe("newer words");
  });
});

describe("an unfinished case that is slow to arrive", () => {
  const words = (n: any): string =>
    typeof n === "string" ? n : Array.isArray(n) ? n.map(words).join(" ") : n && typeof n === "object" ? words(n.props?.children) : "";
  it("says it is still opening, and stops saying so once it is there", async () => {
    server("words");
    const list = env.api.listDrafts, slow = deferred();
    env.api.listDrafts = () => slow.promise;
    mount(Authoring);
    await wait();
    expect(shown().query).toBe("");
    expect(words(lastTree())).toContain("Opening your unfinished case");
    slow.resolve(await list());
    await wait();
    expect(shown().query).toBe("words");
    expect(words(lastTree())).not.toContain("Opening your unfinished case");
  });
});

describe("a phone that changed hands", () => {
  it("saves the second doctor's words though the address names the first doctor's draft", async () => {
    const s = server();
    const save = env.api.saveDraft;
    env.api.saveDraft = async (id: string, body: any) => { if (id === DRAFT) throw refused(404); return save(id, body); };
    mount(Authoring);
    await wait();
    type("second doctor's patient");
    await wait(1500);
    await wait(1500);
    expect(Object.values(s.rows).map((r) => r.form_state.query)).toEqual(["second doctor's patient"]);
    expect(env.url).toContain(Object.keys(s.rows)[0]);
    expect(env.map.size).toBe(0);
  });
});

// Copies kept by the site before 26 December 2026 name no author. One left by
// a doctor who typed with no signal is still on that phone.
describe("a copy on the phone that names no author", () => {
  const leftBehind = () => env.map.set(`cg_draft:buf:${DRAFT}`, JSON.stringify({ state: { ...EMPTY, query: "first doctor's patient" }, savedAt: "2026-12-26T10:00:00Z", screen: "1.2" }));

  it("is not shown to, or saved for, a doctor whose list does not have that draft", async () => {
    const s = server();
    leftBehind();
    await open();
    expect(shown().query).toBe("");
    type("second doctor's patient");
    await wait(1500);
    expect(JSON.stringify(s.rows)).not.toContain("first doctor");
    expect(stored()).toContain("first doctor's patient");
  });

  it("is still offered to the doctor whose list has that draft", async () => {
    server("first doctor's patient, as last saved");
    leftBehind();
    await open();
    expect(asked().first).toBe("Keep what I wrote here");
  });

  // The list failing once must not hide the copy for as long as the page stays open.
  it("is offered to its own doctor when the list fails to load and then loads on Try again", async () => {
    server("first doctor's patient, as last saved");
    const list = env.api.listDrafts;
    env.api.listDrafts = async () => { throw new Error("Failed to fetch"); };
    leftBehind();
    await open();
    expect(propsWith("message")?.message).toContain("did not load");
    env.api.listDrafts = list;
    propsWith("onClick").onClick(); // Try again
    await wait(); await wait(1500);
    expect(asked()?.first).toBe("Keep what I wrote here");
  });
});

describe("discarding from an old page", () => {
  it("in the unfinished list, brings back a draft that has newer words", async () => {
    const s = server("old words");
    mount(ConditionPicker);
    await wait();
    s.laptop("newer words");
    propsWith("drafts").remove(DRAFT);
    await wait();
    expect(s.rows[DRAFT].form_state.query).toBe("newer words");
    expect(propsWith("drafts").drafts[0].state.query).toBe("newer words");
  });

  it("on the form, leaves newer words in the unfinished list", async () => {
    const s = server("old words");
    await open();
    s.laptop("newer words");
    const find = (n: any): any => {
      if (!n || typeof n !== "object") return null;
      if (Array.isArray(n)) { for (const c of n) { const h = find(c); if (h) return h; } return null; }
      return n.props?.children === "discard and start fresh" ? n.props.onClick : find(n.props?.children);
    };
    find(lastTree())();
    await wait(1500);
    expect(shown().query).toBe("");
    expect(s.rows[DRAFT].form_state.query).toBe("newer words");
  });
});

describe("browser storage", () => {
  it("blocked outright: the page still opens and the words still reach the server", async () => {
    const s = server();
    env.storage.blocked = true;
    mount(Authoring);
    await wait();
    type("words");
    await wait(1500);
    expect(s.rows[DRAFT].form_state.query).toBe("words");
  });

  it("full: a first-time doctor can still get past the introduction", async () => {
    server();
    env.storage.full = true;
    mount(Authoring);
    await wait();
    await propsWith("onStart").onStart("guided", null);
    await wait();
    expect(propsWith("onStart")).toBeNull();
  });

  it("filled by our own saved guideline pages: they make way for the doctor's words", async () => {
    env.api.listDrafts = env.api.saveDraft = async () => { throw new Error("offline"); };
    env.url = CONDITIONS;
    env.storage.setItem("cg_api_v2:/api/v1/conditions", "x".repeat(5000));
    env.storage.quota = 5000;
    mount(Authoring);
    await wait();
    type("words");
    await wait(1500);
    expect(stored()).toContain("words");
  });
});

describe("the address", () => {
  it("gets the draft id back if a jump made before it was added drops it", async () => {
    server();
    mount(Authoring);
    await wait();
    env.url = `${CONDITIONS}&screen=2.1`;
    type("a");
    expect(env.url).toContain(DRAFT);
  });
});

describe("a draft from before drafts lived on the server", () => {
  it("is sent up once, though the first reply was lost", async () => {
    const s = server();
    env.storage.setItem("cg_draft:1:", JSON.stringify({ state: { query: "2025 words" }, savedAt: "2025-01-01T00:00:00Z" }));
    const save = env.api.saveDraft;
    env.api.saveDraft = async (id: string, body: any) => { await save(id, body); throw new Error("reply lost"); };
    await migrateLegacyDrafts();
    env.api.saveDraft = save;
    await migrateLegacyDrafts();
    expect(Object.keys(s.rows)).toHaveLength(1);
  });
});

describe("a draft the server refuses because of a limit", () => {
  const TOO_LONG = "This case is not saved to your account yet. It is too long: the most we can hold is about 500,000 characters. Make it shorter.";
  const TOO_MANY = "This case is not saved to your account yet. You have 50 unfinished cases, the most an account can hold. Submit or discard one of the others to make room.";
  // The text on the page itself, not inside the components it uses.
  const words = (n: any): string =>
    typeof n === "string" ? n : Array.isArray(n) ? n.map(words).join(" ") : n && typeof n === "object" ? words(n.props?.children) : "";
  const page = () => words(lastTree());
  // Refuses new drafts while `full`, and any draft over 100 characters.
  function limited() {
    const s = server();
    const save = env.api.saveDraft;
    const limit = { full: false, tries: 0 };
    env.api.saveDraft = async (id: string, body: any) => {
      limit.tries++;
      if (body.form_state.query.length > 100) throw refused(413, { limit: "size", errors: [TOO_LONG] });
      if (limit.full && !s.rows[id]) throw refused(422, { limit: "count", errors: [TOO_MANY] });
      return save(id, body);
    };
    return { s, limit };
  }

  it("too many drafts: says so, keeps the words, and saves them once there is room", async () => {
    const { s, limit } = limited();
    limit.full = true;
    await open();
    type("the fifty-first case");
    await wait(1500);
    expect(page()).toContain(TOO_MANY);
    expect(page()).toContain("On this device only");
    expect(shown().query).toBe("the fifty-first case");
    expect(stored()).toContain("the fifty-first case");

    limit.full = false;
    await wait(15000);
    await wait(1500);
    expect(s.rows[DRAFT].form_state.query).toBe("the fifty-first case");
    expect(page()).not.toContain(TOO_MANY);
    expect(page()).toContain("Saved");
  });

  it("too long: says so, keeps the words, does not send them again and again, and saves once shortened", async () => {
    const { s, limit } = limited();
    await open();
    const long = "long ".repeat(30);
    type(long);
    await wait(1500);
    expect(page()).toContain(TOO_LONG);
    expect(shown().query).toBe(long);
    expect(stored().split(long)).toHaveLength(2); // one copy, not one more for every try
    await wait(60000);
    expect(limit.tries).toBe(1);

    type("short");
    await wait(1500);
    expect(s.rows[DRAFT].form_state.query).toBe("short");
    expect(page()).not.toContain(TOO_LONG);
  });

  it("does not say the words are on this device when the browser refused them too", async () => {
    const { limit } = limited();
    limit.full = true;
    await open();
    env.storage.full = true;
    type("nowhere but on screen");
    await wait(1500);
    expect(page()).toContain(TOO_MANY);
    expect(page()).not.toContain("On this device only");
    expect(page()).toContain("Not saved");
  });

  it("while choosing between two versions: gives the reason, and keeps both", async () => {
    const s = server("start");
    await open();
    const save = env.api.saveDraft;
    env.api.saveDraft = async (id: string, body: any) => {
      if (!s.rows[id]) throw refused(422, { limit: "count", errors: [TOO_MANY] });
      return save(id, body);
    };
    s.laptop("laptop words");
    type("phone words");
    await wait(1500);
    asked().onFirst();
    await wait();
    expect(asked().failed).toBe(TOO_MANY);
    expect(s.rows[DRAFT].form_state.query).toBe("laptop words");
    expect(stored()).toContain("phone words");
  });
});

// Reproduced, not fixed. `it.fails` turns red the day one of these is.
describe("still open", () => {
  it.fails("a submit whose reply was lost, then edited and pressed again, files two cases", async () => {
    const s = server("words");
    const create = env.api.createEvalCase;
    env.api.createEvalCase = async (b: any) => { await create(b); throw new Error("reply lost"); };
    await open();
    pressSubmit();
    await wait();
    env.api.createEvalCase = create;
    type("words, corrected");
    pressSubmit();
    await wait();
    expect(s.cases).toHaveLength(1);
  });

  it.fails("two tabs editing the same submitted case: the last one typed in keeps the only local copy", async () => {
    env.url = "";
    env.caseId = "7";
    env.editCase = { id: 7, query: "as submitted", updated_at: "v1", author_user_id: 1, expected_response: { conditions: ONE } };
    mount(Authoring);
    await wait();
    writeEditBuffer(7, { ...READY, query: "the other tab" }, "v1");
    type("this tab");
    await wait();
    expect(stored()).toContain("the other tab");
  });
});
