// Supabase Auth (ADR-031). supabase-js owns the session (sign-in, refresh,
// OAuth callback handling); whenever a session exists we ask the backend
// who that verified identity is via GET /auth/me — which also creates/links
// the app's users row on first sign-in.
//
// Sign-in loop fix (14 Dec 2026): a doctor clicked the emailed link and landed on the email form again.
// Two causes, both handled here: (1) /auth/me failed once (the free server waking up, or a network that
// cannot reach it) and the app treated a signed-in doctor as signed out; it now retries, and if the server
// still does not answer it says so instead of showing the form. (2) The link was expired or already used
// (Supabase returns #error_code=otp_expired); the error is read on arrival so the sign-in page can say so.

import { createContext, useContext, useEffect, useRef, useState } from "react";
import { api, ApiError } from "./api/client";
import { supabase, signOutOnThisDevice, signInOnThisDevice, onSignInRemovedElsewhere } from "./supabase";
import { isIdentityEvent, isRedundantSignIn } from "./authEvents";
import type { AuthUser } from "./types";

interface AuthState {
  user: AuthUser | null;
  loading: boolean;
  logout: () => Promise<void>;
  // Re-fetch /auth/me after a profile write (cadre, contribute opt-in) so
  // every consumer sees the updated user without a reload.
  refresh: () => Promise<void>;
  // Signed in with Supabase, but the ClinicalGuard server did not answer who the user is.
  serverDown: boolean;
  // Try /auth/me again after serverDown.
  retry: () => void;
  // A sign-in link that came back with an error (expired or already used), read from the address on arrival.
  linkError: boolean;
}

const AuthContext = createContext<AuthState | null>(null);

// Read before supabase-js and the router clear the address: a failed email link returns as
// #error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired.
function readLinkError(): boolean {
  const h = new URLSearchParams(window.location.hash.slice(1));
  const q = new URLSearchParams(window.location.search);
  return !!(h.get("error_code") || h.get("error_description") || q.get("error_code") || q.get("error_description"));
}
const LINK_ERROR = readLinkError();

// The free server can take most of a minute to wake; retry across that, each try limited so a network
// that silently drops the request cannot hang sign-in.
const RETRY_DELAYS_MS = [0, 3000, 8000, 15000];
const TRY_TIMEOUT_MS = 15000;
const sleep = (ms: number) => new Promise((r) => window.setTimeout(r, ms));
function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([p, new Promise<T>((_, reject) => window.setTimeout(() => reject(new Error("timeout")), ms))]);
}

// Who the signed-in user is. A 401 means the server rejected the session (treat as signed out);
// anything else (network error, 5xx, timeout) is retried, then reported as the server not answering.
async function whoAmI(stale: () => boolean): Promise<AuthUser | "rejected" | "down" | null> {
  for (const delay of RETRY_DELAYS_MS) {
    if (delay) await sleep(delay);
    if (stale()) return null;
    try {
      return await withTimeout(api.me(), TRY_TIMEOUT_MS);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) return "rejected";
      console.error(e);
    }
  }
  return "down";
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [serverDown, setServerDown] = useState(false);
  const run = useRef(0);

  // Only the latest run may end the loading state: the first page load and Supabase's own sign-in event
  // both start one, and an earlier, cancelled run must not leave "not loading, no user" for even a moment
  // (that is the state that sends a signed-in doctor back to the email form).
  // The identity /auth/me last confirmed. A repeat SIGNED_IN for this same id
  // is ignored (see authEvents.ts) so the page underneath — the half-written
  // case — is not unmounted by a spinner for an identity we already have.
  const known = useRef<string | null>(null);

  async function resolveUser(uid: string | null) {
    const id = ++run.current;
    const stale = () => id !== run.current;
    known.current = null;
    if (!uid) { setUser(null); setServerDown(false); setLoading(false); return; }
    setLoading(true);
    const who = await whoAmI(stale);
    if (stale() || who === null) return;
    const resolved = who === "rejected" || who === "down" ? null : who;
    known.current = resolved ? uid : null;
    setUser(resolved);
    setServerDown(who === "down");
    setLoading(false);
  }

  // The sign-in kept on this device, on arrival and on "Try again". When it could not be renewed
  // (no answer from the sign-in service) the doctor is told to try again, not shown the sign-in form.
  function checkSignIn() {
    signInOnThisDevice().then(({ uid, unreachable }) => {
      if (!unreachable) { void resolveUser(uid); return; }
      run.current++; // ignore any answer still in flight
      known.current = null;
      setUser(null);
      setServerDown(true);
      setLoading(false);
    });
  }

  useEffect(() => {
    checkSignIn();

    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      const uid = session?.user.id ?? null;
      if (isRedundantSignIn(event, uid, known.current)) return;
      if (isIdentityEvent(event)) {
        resolveUser(uid);
      }
    });

    // "Log out" in another tab with no network: the library sends this tab no notice of it.
    const off = onSignInRemovedElsewhere(() => { void resolveUser(null); });

    return () => {
      run.current++; // ignore any answer still in flight
      sub.subscription.unsubscribe();
      off();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function logout() {
    // With no network the library sends no "signed out" notice, so forget the doctor here: an answer
    // still on its way must not sign them back in, and the same doctor signing in again is not a repeat.
    run.current++;
    known.current = null;
    await signOutOnThisDevice();
    setUser(null);
    setServerDown(false);
  }

  async function refresh() {
    try {
      setUser(await api.me());
    } catch {
      /* keep the current user — a failed refresh shouldn't log anyone out */
    }
  }

  function retry() {
    setLoading(true);
    setServerDown(false);
    checkSignIn();
  }

  return (
    <AuthContext.Provider value={{ user, loading, logout, refresh, serverDown, retry, linkError: LINK_ERROR }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
