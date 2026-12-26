// LocalStorage form storage. Since v1.7 this is no longer where drafts live —
// the server is (ADR-034, see drafts.ts). Two jobs remain:
//
//   1. the crash buffer, keyed by draft id, holding the seconds between a
//      keystroke and the debounced PUT that follows it;
//   2. reading drafts written under the old condition-keyed scheme, so
//      migrateLegacyDrafts can push them up once and clear them.

import type { ConditionRef } from "./types";

const PREFIX = "cg_draft:";
// Copies of guideline pages (api/client.ts). They can be fetched again.
const CACHE_PREFIX = "cg_api_";

// Small settings. A browser with site storage blocked throws on any use of it,
// which used to leave a blank page.
const area = (kind: "local" | "session") => (kind === "local" ? localStorage : sessionStorage);
export function recall(kind: "local" | "session", key: string): string | null {
  try { return area(kind).getItem(key); } catch { return null; }
}
export function remember(kind: "local" | "session", key: string, value: string): void {
  try { area(kind).setItem(key, value); } catch { /* blocked or full: forgotten on reload */ }
}

function clearCaches(): boolean {
  const keys = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)).filter((k) => k?.startsWith(CACHE_PREFIX));
  keys.forEach((k) => localStorage.removeItem(k!));
  return keys.length > 0;
}

export interface Draft<T> {
  state: T;
  savedAt: string;
  // Where the author was when they last typed, so resuming returns them to
  // the question they stopped on rather than to the top of the flow.
  screen?: string;
  // The server's own timestamp for the version this buffer was typed over (null:
  // there was none). If the server has moved on since, both copies are kept and
  // the author chooses.
  base?: string | null;
  // Draft saves sent but not yet answered, to recognise our own words.
  sent?: object[];
  // The conditions the case is about, so it can be listed and reopened when the
  // server has never had it.
  refs?: ConditionRef[];
  // The server id a pre-v1.7 draft was first sent up under (migrateLegacyDrafts).
  id?: string;
}

export interface DraftEntry<T> extends Draft<T> {
  slug: string;
}

// `slug` identifies the selection (e.g. the set of conditions+subtypes being authored).
export function saveDraft<T>(slug: string, state: T, screen?: string, base?: string | null, sent?: object[], refs?: ConditionRef[]): string | null {
  const savedAt = new Date().toISOString();
  const put = () => localStorage.setItem(PREFIX + slug, JSON.stringify({ state, savedAt, screen, base, sent, refs }));
  try {
    try {
      put();
    } catch (e) {
      // Full: our own copies of guideline pages go before a doctor's words do.
      if (!clearCaches()) throw e;
      put();
    }
  } catch {
    // A full phone (or Safari private mode) throws here. This runs inside a
    // render effect, so an uncaught throw blanks the page the author is
    // typing into — far worse than losing the crash buffer for one keystroke.
    return null;
  }
  return savedAt;
}

export function loadDraft<T>(slug: string): Draft<T> | null {
  try {
    const raw = localStorage.getItem(PREFIX + slug);
    return raw ? (JSON.parse(raw) as Draft<T>) : null;
  } catch {
    return null;
  }
}

// Updates what is known about a stored buffer without touching its words.
export function patchDraft(slug: string, patch: { base?: string | null; sent?: object[]; id?: string }): void {
  try {
    const buf = loadDraft(slug);
    if (buf) localStorage.setItem(PREFIX + slug, JSON.stringify({ ...buf, ...patch }));
  } catch {
    /* storage refused: the older record stays */
  }
}

export function clearDraft(slug: string): void {
  try { localStorage.removeItem(PREFIX + slug); } catch { /* blocked: nothing was stored */ }
}

// Every unfinished case on this device, newest first. Without this a draft was
// only reachable by its exact URL — an author who closed the tab had no way
// back to work they had already done, which is what physician feedback hit.
export function listDrafts<T>(): DraftEntry<T>[] {
  const out: DraftEntry<T>[] = [];
  let count = 0;
  try { count = localStorage.length; } catch { /* blocked: nothing was stored */ }
  for (let i = 0; i < count; i++) {
    const key = localStorage.key(i);
    if (!key || !key.startsWith(PREFIX)) continue;
    try {
      const parsed = JSON.parse(localStorage.getItem(key) ?? "") as Draft<T>;
      if (parsed && parsed.state) out.push({ ...parsed, slug: key.slice(PREFIX.length) });
    } catch {
      /* corrupt entry — skip rather than break the whole list */
    }
  }
  return out.sort((a, b) => (a.savedAt < b.savedAt ? 1 : -1));
}
