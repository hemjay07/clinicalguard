// "Log out" on a phone that changes hands. The sign-in library first renews a
// sign-in that is past its hour, and when that request does not get through it
// gives up and leaves the sign-in on the phone. The page then looked signed out,
// and the next person to open it was the first doctor again.
// Runs the real library; only the network and the browser's store are stood in for.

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
  };
  // The library keeps a sign-in in the browser's store only when it finds a browser.
  const heard = new Map<string, Set<(e: any) => void>>();
  g.window = {
    localStorage: g.localStorage, location: new URL("http://localhost/"),
    addEventListener: (name: string, f: (e: any) => void) => { if (!heard.has(name)) heard.set(name, new Set()); heard.get(name)!.add(f); },
    removeEventListener: (name: string, f: (e: any) => void) => { heard.get(name)?.delete(f); },
  };
  g.document = { visibilityState: "visible", addEventListener: () => {}, removeEventListener: () => {} };
  const env = { map, heard, calls: [] as string[], answer: (_url: string): Promise<Response> => Promise.reject(new TypeError("Failed to fetch")) };
  g.fetch = (url: any) => { env.calls.push(String(url)); return env.answer(String(url)); };
  return env;
});

let supabase: any, signOutOnThisDevice: () => Promise<void>, signInOnThisDevice: () => Promise<{ uid: string | null; unreachable: boolean }>;
let onSignInRemovedElsewhere: (then: () => void) => () => void;

const KEY = "sb-sgkyiistoezuvsdfwzqg-auth-token";
const signedIn = (expiresInSeconds: number) => env.map.set(KEY, JSON.stringify({
  access_token: "a", refresh_token: "r", token_type: "bearer", expires_in: 3600,
  expires_at: Math.floor(Date.now() / 1000) + expiresInSeconds, user: { id: "u1", email: "doctor.a@example.com" },
}));
const noNetwork = () => Promise.reject(new TypeError("Failed to fetch"));
// Lets the library's own waits between tries run out.
async function finish(p: Promise<unknown>) {
  let done = false;
  p.then(() => { done = true; }, () => { done = true; });
  for (let i = 0; i < 400 && !done; i++) await vi.advanceTimersByTimeAsync(500);
  expect(done).toBe(true);
}

// A new copy of the library for each test, so one test's unfinished request is not the next one's.
beforeEach(async () => {
  vi.useFakeTimers(); env.map.clear(); env.calls.length = 0; env.answer = noNetwork;
  vi.resetModules();
  ({ supabase, signOutOnThisDevice, signInOnThisDevice, onSignInRemovedElsewhere } = await import("./supabase"));
});
afterEach(() => { vi.useRealTimers(); });

describe("Log out", () => {
  it("the library's own sign-out leaves the sign-in on the phone when it is past its hour and the network is down", async () => {
    signedIn(-60);
    let result: any;
    await finish(supabase.auth.signOut().then((r: any) => { result = r; }));
    expect(result.error).toBeTruthy();
    expect(env.map.has(KEY)).toBe(true);
  });

  it("removes the sign-in from the phone when it is past its hour and the network is down", async () => {
    signedIn(-60);
    await finish(signOutOnThisDevice());
    expect(env.map.has(KEY)).toBe(false);
    expect((await supabase.auth.getSession()).data.session).toBeNull();
  });

  it("does not keep the doctor waiting on a network that never answers", async () => {
    signedIn(-60);
    env.answer = () => new Promise(() => {});
    let done = false;
    signOutOnThisDevice().then(() => { done = true; });
    await vi.advanceTimersByTimeAsync(6000);
    expect(done).toBe(true);
    expect(env.map.has(KEY)).toBe(false);
  });

  // The network is slow, not dead: the renewal is answered after Log out has given up waiting.
  it("stays logged out when the renewal is answered after the wait is over", async () => {
    signedIn(-60);
    env.answer = (url) => new Promise((resolve, reject) => setTimeout(() => {
      if (!url.includes("/token")) return reject(new TypeError("Failed to fetch"));
      resolve(new Response(JSON.stringify({
        access_token: "a2", refresh_token: "r2", token_type: "bearer", expires_in: 3600,
        expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: "u1", email: "doctor.a@example.com" },
      }), { status: 200, headers: { "content-type": "application/json" } }));
    }, 8000));
    let done = false;
    signOutOnThisDevice().then(() => { done = true; });
    await vi.advanceTimersByTimeAsync(6000);
    expect(done).toBe(true);
    expect(env.map.has(KEY)).toBe(false);
    for (let i = 0; i < 240; i++) await vi.advanceTimersByTimeAsync(500);
    expect(env.calls.some((u) => u.includes("/token"))).toBe(true);
    expect(env.map.has(KEY)).toBe(false);
    expect((await supabase.auth.getSession()).data.session).toBeNull();
  });

  it("tells a tab that is listening when another tab takes the sign-in off the phone", () => {
    let told = 0;
    const off = onSignInRemovedElsewhere(() => { told++; });
    const say = (e: object) => env.heard.get("storage")?.forEach((f) => f(e));
    say({ key: KEY, newValue: "{}" });          // renewed in another tab
    say({ key: "cg_draft:buf:x", newValue: null }); // something else removed
    expect(told).toBe(0);
    say({ key: KEY, newValue: null });
    say({ key: null, newValue: null });         // the whole store cleared
    expect(told).toBe(2);
    off();
    say({ key: KEY, newValue: null });
    expect(told).toBe(2);
  });

  it("still tells the sign-in service when the network works", async () => {
    signedIn(3000);
    env.answer = async () => new Response(null, { status: 204 });
    await finish(signOutOnThisDevice());
    expect(env.calls.some((u) => u.includes("/auth/v1/logout"))).toBe(true);
    expect(env.map.has(KEY)).toBe(false);
  });
});

// A doctor comes back after more than an hour, so the sign-in has to be renewed
// before anything else. When that request did not get through, the app took the
// doctor for signed out and showed the sign-in form.
describe("coming back with a sign-in past its hour", () => {
  const answer = (p: Promise<{ uid: string | null; unreachable: boolean }>) => {
    let got: any;
    return finish(p.then((r) => { got = r; })).then(() => got);
  };

  it("is not taken for signed out when the renewal does not get through", async () => {
    signedIn(-60);
    expect(await answer(signInOnThisDevice())).toEqual({ uid: null, unreachable: true });
    expect(env.map.has(KEY)).toBe(true);
  });

  it("is signed out when the sign-in service refuses the renewal", async () => {
    signedIn(-60);
    env.answer = async () => new Response(JSON.stringify({ code: 400, error_code: "refresh_token_not_found", msg: "Invalid Refresh Token: Refresh Token Not Found" }), { status: 400, headers: { "content-type": "application/json" } });
    expect(await answer(signInOnThisDevice())).toEqual({ uid: null, unreachable: false });
    expect(env.map.has(KEY)).toBe(false);
  });

  it("is signed out when there is no sign-in at all", async () => {
    expect(await answer(signInOnThisDevice())).toEqual({ uid: null, unreachable: false });
  });

  it("is signed in when the sign-in is still good", async () => {
    signedIn(3000);
    expect(await answer(signInOnThisDevice())).toEqual({ uid: "u1", unreachable: false });
  });
});
