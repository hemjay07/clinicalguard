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

// A sign-in past its hour is renewed before a request goes out. When the renewal
// gets no answer the library says "no session" and keeps the sign-in. The request
// used to go out without it and come back "Not authenticated": a signed-in doctor
// was then shown the sign-in form, or "Submission failed: Not authenticated".
const { AuthRetryableFetchError } = await import("@supabase/supabase-js");

describe("a sign-in that could not be renewed", () => {
  const lost = async () => ({ data: { session: null }, error: new AuthRetryableFetchError("Failed to fetch", 0) });
  const server = (status: number) => { globalThis.fetch = (async () => new Response("{}", { status })) as typeof fetch; };

  it("a refusal that follows fails as a lost connection does, not as a refusal", async () => {
    server(401);
    const answer = auth.getSession;
    auth.getSession = lost;
    const failure: any = await api.me().then(() => null, (e) => e);
    auth.getSession = answer;
    expect(failure).toBeInstanceOf(Error);
    expect(failure.status).toBeUndefined();
  });

  it("a page open to everyone still loads", async () => {
    server(200);
    const answer = auth.getSession;
    auth.getSession = lost;
    const got = await api.health().then(() => "loaded", () => "failed");
    auth.getSession = answer;
    expect(got).toBe("loaded");
  });

  it("a refusal to a visitor who is not signed in is still a refusal", async () => {
    server(401);
    const failure: any = await api.me().then(() => null, (e) => e);
    expect(failure.status).toBe(401);
  });
});
