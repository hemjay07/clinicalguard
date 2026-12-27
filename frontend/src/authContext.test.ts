// "Log out" with no network takes the sign-in off the phone without the sign-in
// library's own notice, so the app has to forget the doctor by itself: in this
// tab, and in any other tab open on the same phone.
// Drives the real AuthProvider through testHarness.ts.

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const env = vi.hoisted(() => {
  const g = globalThis as any;
  g.window = { location: { hash: "", search: "" }, setTimeout: (f: () => void, ms: number) => g.setTimeout(f, ms) };
  return {
    onDevice: { uid: "u1" as string | null, unreachable: false },
    event: (_e: string, _s: unknown) => {},
    removedElsewhere: () => {},
    me: 0,
  };
});

vi.mock("react", async () => {
  const actual = await vi.importActual<any>("react");
  const { hooks } = await import("./testHarness");
  return { ...actual, default: { ...actual, ...hooks }, ...hooks };
});
vi.mock("./api/client", () => ({
  api: { me: async () => { env.me++; return { id: 1, display_name: "Doctor A" }; } },
  ApiError: class extends Error {},
}));
vi.mock("./supabase", () => ({
  supabase: { auth: { onAuthStateChange: (f: any) => { env.event = f; return { data: { subscription: { unsubscribe: () => {} } } }; } } },
  signInOnThisDevice: async () => env.onDevice,
  // No network: the sign-in is removed from the store, and the library says nothing.
  signOutOnThisDevice: async () => { env.onDevice = { uid: null, unreachable: false }; },
  onSignInRemovedElsewhere: (f: () => void) => { env.removedElsewhere = f; return () => {}; },
}));

const { mount, unmount, settle, propsWith } = await import("./testHarness");
const { AuthProvider } = await import("./AuthContext");

const auth = () => propsWith("value").value;
async function wait() { settle(); await vi.advanceTimersByTimeAsync(0); settle(); }
const page = () => AuthProvider({ children: null });

beforeEach(async () => {
  vi.useFakeTimers();
  env.onDevice = { uid: "u1", unreachable: false };
  env.me = 0;
  mount(page);
  await wait();
  expect(auth().user?.display_name).toBe("Doctor A");
});
afterEach(() => { unmount(); vi.useRealTimers(); });

describe("after Log out with no network", () => {
  it("the same doctor signing in again in this tab is signed in, not ignored", async () => {
    await auth().logout();
    await wait();
    expect(auth().user).toBeNull();
    env.event("SIGNED_IN", { user: { id: "u1" } });
    await wait();
    expect(auth().user?.display_name).toBe("Doctor A");
  });

  it("an answer about the doctor that was still on its way does not sign them back in", async () => {
    env.event("SIGNED_IN", { user: { id: "u2" } }); // asks the server who this is; the answer is on its way
    await auth().logout();
    await wait();
    expect(auth().user).toBeNull();
  });

  it("another tab on the same phone stops showing the doctor", async () => {
    env.removedElsewhere();
    await wait();
    expect(auth().user).toBeNull();
    expect(auth().loading).toBe(false);
  });
});
