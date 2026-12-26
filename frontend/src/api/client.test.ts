import { describe, it, expect, vi, afterEach } from "vitest";

const auth = vi.hoisted(() => ({ getSession: async (): Promise<any> => ({ data: { session: null } }) }));
vi.mock("../supabase", () => ({ supabase: { auth: { getSession: () => auth.getSession() } } }));
const { api } = await import("./client");

describe("requests", () => {
  it("name a content type only when they send something, so a plain read needs no permission round trip", async () => {
    const seen: Record<string, string>[] = [];
    globalThis.fetch = (async (_url: string, init: RequestInit) => {
      seen.push(init.headers as Record<string, string>);
      return new Response("[]", { status: 200 });
    }) as typeof fetch;
    await api.evalCaseCount();
    await api.saveDraft("d1", { condition_ids: [], form_state: {}, screen_id: null });
    expect(seen[0]).toEqual({});
    expect(seen[1]["Content-Type"]).toBe("application/json");
  });
});

describe("what a doctor sends, on a network that never answers", () => {
  afterEach(() => { vi.useRealTimers(); });
  const sends: [string, () => Promise<unknown>][] = [
    ["a new case", () => api.createEvalCase({} as any)],
    ["an edit", () => api.updateEvalCase(7, {} as any)],
    ["a draft", () => api.saveDraft("d1", { condition_ids: [], form_state: {}, screen_id: null })],
  ];
  // Like the browser's own: silent until told to stop.
  const silent = (sent: string[]) => ((url: string, init: RequestInit) => new Promise((_, reject) => {
    const stop = () => reject(new DOMException("aborted", "AbortError"));
    if (init.signal?.aborted) return stop();
    sent.push(url);
    init.signal?.addEventListener("abort", stop);
  })) as unknown as typeof fetch;
  function watch(send: () => Promise<unknown>) {
    const seen = { state: "waiting" };
    send().then(() => { seen.state = "sent"; }, () => { seen.state = "failed"; });
    return seen;
  }

  it.each(sends)("%s gives the form back after 90 seconds, not before", async (_name, send) => {
    vi.useFakeTimers();
    globalThis.fetch = silent([]);
    const seen = watch(send);
    await vi.advanceTimersByTimeAsync(89_000);
    expect(seen.state).toBe("waiting");
    await vi.advanceTimersByTimeAsync(1_000);
    expect(seen.state).toBe("failed");
  });

  it.each(sends)("%s does too when it is the sign-in that never answers, and is not sent later", async (_name, send) => {
    vi.useFakeTimers();
    const sent: string[] = [];
    globalThis.fetch = silent(sent);
    const answer = auth.getSession;
    let late!: () => void;
    auth.getSession = () => new Promise((r) => { late = () => r({ data: { session: null } }); });
    const seen = watch(send);
    auth.getSession = answer;
    await vi.advanceTimersByTimeAsync(90_000);
    expect(seen.state).toBe("failed");
    late();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(sent).toEqual([]);
  });
});
