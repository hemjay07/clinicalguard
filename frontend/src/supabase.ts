// Supabase Auth client (ADR-031). Sign-in happens against Supabase (Google
// OAuth primary, email magic link fallback); the backend only ever sees the
// resulting access token as a Bearer header and verifies it against the
// project JWKS. The publishable key is public by design.

import { createClient, isAuthRetryableFetchError } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL ?? "https://sgkyiistoezuvsdfwzqg.supabase.co";
const key =
  import.meta.env.VITE_SUPABASE_ANON_KEY ??
  "sb_publishable_uvVmEuIi4JR2SUyU2h953g_XP--kRUg";

export const supabase = createClient(url, key);

// "Log out" leaves no sign-in on this device, whatever the network does. The
// library first renews a sign-in that is past its hour; when that request does
// not get through it gives up and keeps the sign-in, and it waits up to half a
// minute to find out. The page looked signed out, and the next person to open it
// on that phone was the same doctor again. The service is still told when it can be.
const SIGN_OUT_WAIT_MS = 5000;

const storageKey = () => (supabase.auth as unknown as { storageKey?: string }).storageKey;

export async function signOutOnThisDevice(): Promise<void> {
  const told = supabase.auth.signOut().then(({ error }) => !error, () => false);
  const gaveUp = new Promise<boolean>((resolve) => setTimeout(() => resolve(false), SIGN_OUT_WAIT_MS));
  if (await Promise.race([told, gaveUp])) return;
  // A renewal that lands after this is discarded by the library, which checks the store first.
  const key = storageKey();
  if (!key) return;
  for (const k of [key, `${key}-user`, `${key}-code-verifier`]) {
    try { localStorage.removeItem(k); } catch { /* blocked: nothing was stored */ }
  }
}

// Who is signed in on this device. A sign-in past its hour is renewed first; when
// that request does not get through, the library answers "nobody" and keeps the
// sign-in. That is a doctor we could not check, not a doctor who is signed out.
export async function signInOnThisDevice(): Promise<{ uid: string | null; unreachable: boolean }> {
  const { data, error } = await supabase.auth.getSession();
  const uid = data.session?.user.id ?? null;
  return { uid, unreachable: !uid && isAuthRetryableFetchError(error) };
}

// The removal above reaches other tabs only as the browser's own notice that the store changed; the
// library's "signed out" notice is not sent. Calls back when the sign-in is taken out of the store by
// another tab. Returns the way to stop listening.
export function onSignInRemovedElsewhere(then: () => void): () => void {
  const heard = (e: StorageEvent) => { if ((e.key === null || e.key === storageKey()) && !e.newValue) then(); };
  window.addEventListener("storage", heard);
  return () => window.removeEventListener("storage", heard);
}
