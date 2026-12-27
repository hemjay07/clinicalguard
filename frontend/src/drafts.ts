// Client half of server-side drafts (ADR-034).
//
// The server row is the source of truth: a case begun on a phone is on the
// laptop, and clearing site data no longer destroys work. localStorage is
// demoted to a crash buffer — it catches the seconds between a keystroke and
// the debounced PUT that follows, and it is discarded as soon as the server
// has caught up.
//
// Draft identity is minted by the client so a draft keeps one id across
// debounced saves, and across a reload that lands before the first response.

import { api } from "./api/client";
import { loadDraft, saveDraft, patchDraft, clearDraft, listDrafts } from "./storage";
import { refsFromSlug } from "./selection";
import type { CaseDraftDto, ConditionRef } from "./types";
import { isBlank } from "./caseForm";
import type { FormState } from "./caseForm";
import { sameForm, tidy } from "./versions";

export const BUFFER_PREFIX = "buf:";
const LEGACY_MIGRATED_KEY = "cg_drafts_migrated_v17";

export function mintDraftId(): string {
  // randomUUID needs a secure context; the fallback keeps local http dev and
  // any older mobile browser working rather than throwing mid-authoring.
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
  });
}

// --- crash buffer -------------------------------------------------------------
// Keyed by draft id, not by condition set, so it lines up with the server row.

// Each author's buffers are kept apart, so a second doctor on the same phone
// is neither shown nor able to clear the first one's words. Buffers written
// before this carry no owner and are still read.
const bufferKey = (draftId: string, owner?: number): string =>
  BUFFER_PREFIX + (owner === undefined ? "" : `u${owner}:`) + draftId;

// Returns null when the browser refused to store it.
export function writeBuffer(
  draftId: string, state: FormState, screen: string, owner?: number,
  base?: string | null, sent?: object[], refs?: ConditionRef[],
): string | null {
  return saveDraft(bufferKey(draftId, owner), state, screen, base, sent, refs);
}

export function patchBuffer(draftId: string, owner: number | undefined, patch: { base?: string | null; sent?: object[] }): void {
  patchDraft(bufferKey(draftId, owner), patch);
}

// What was typed into a resumed draft before the draft itself had arrived. Kept
// apart: a few fields must never pass for the whole case.
export const typedId = (draftId: string): string => "typed:" + draftId;

export function readBuffer(draftId: string, owner?: number) {
  return loadDraft<FormState>(bufferKey(draftId, owner)) ?? loadDraft<FormState>(BUFFER_PREFIX + draftId);
}

export function dropBuffer(draftId: string, owner?: number): void {
  clearDraft(bufferKey(draftId, owner));
  clearDraft(BUFFER_PREFIX + draftId);
}

// One tab's hold on that copy, which every tab open on the draft shares. Words
// in it that this tab neither wrote nor read are another tab's, not yet sent:
// they are never patched or dropped from here, and before being written over
// they move to a draft id of their own, where the unfinished list finds them.
export function localCopy(draftId: string, owner?: number) {
  let held: string | null = null;
  // False while a copy that names no author cannot be shown to be this author's.
  let unnamed = true;
  const stored = () => (unnamed ? readBuffer(draftId, owner) : loadDraft<FormState>(bufferKey(draftId, owner)));
  const others = () => {
    const buf = stored();
    return buf && JSON.stringify(buf.state) !== held ? buf : null;
  };
  return {
    // Asked again on every load: one failed load must not hide the copy for as long as the page is open.
    ownOnly(only: boolean): void { unnamed = !only; },
    read() {
      const buf = stored();
      if (buf) held = JSON.stringify(buf.state);
      return buf;
    },
    // False when the browser refused to store it.
    write(state: FormState, screen: string, refs: ConditionRef[], base?: string | null, sent?: object[]): boolean {
      const text = JSON.stringify(state);
      const other = others();
      // A retry of words already stored; the other tab moved them aside.
      if (other && held === text) return true;
      if (other && JSON.stringify(other.state) !== text && writeBuffer(mintDraftId(), other.state, other.screen ?? "", owner, null, [], other.refs ?? refs) === null) return false;
      if (writeBuffer(draftId, state, screen, owner, base, sent, refs) === null) return false;
      held = text;
      return true;
    },
    patch(patch: { base?: string | null; sent?: object[] }): void {
      if (!others()) patchBuffer(draftId, owner, patch);
    },
    drop(): void {
      if (others()) return;
      if (unnamed) dropBuffer(draftId, owner);
      else clearDraft(bufferKey(draftId, owner));
    },
  };
}

// --- edits to a submitted case ------------------------------------------------
//
// Editing a submitted case kept nothing anywhere until the doctor pressed
// Submit: a reload, a closed tab or a crash threw the edits away, while the
// header said "No unsaved changes" throughout. These keep a local copy, keyed
// by case, stamped with the server copy it was taken from so it can never be
// laid over a newer version edited on another device.

export const EDIT_PREFIX = "edit-";

export function editBufferId(caseId: number | string): string {
  return EDIT_PREFIX + caseId;
}

export function writeEditBuffer(caseId: number | string, state: FormState, base: string): string | null {
  return saveDraft(BUFFER_PREFIX + editBufferId(caseId), state, undefined, base);
}

// The buffered edits, but only if they were taken from the copy of the case we
// are looking at now. A mismatch means the server moved on; the server wins.
export function readEditBuffer(caseId: number | string, base: string): FormState | null {
  const buf = loadDraft<FormState>(BUFFER_PREFIX + editBufferId(caseId));
  if (!buf || buf.base !== base) return null;
  return buf.state;
}

export function dropEditBuffer(caseId: number | string): void {
  clearDraft(BUFFER_PREFIX + editBufferId(caseId));
}

// Edits taken from an earlier version of the case: not restored by themselves,
// and not thrown away either.
export function readStaleEditBuffer(caseId: number | string, base: string): FormState | null {
  const buf = loadDraft<FormState>(BUFFER_PREFIX + editBufferId(caseId));
  return buf && buf.base !== base ? buf.state : null;
}

// Whether resuming a draft must stop and say so rather than opening an empty
// form. Tapping Continue on a draft and having the list fetch fail used to
// open a blank form under that draft's id; the first word typed was then
// autosaved over the whole draft a second and a half later, and the server
// keeps no older copy. If we were asked for a specific draft, the fetch
// failed, and this device has no buffer to fall back on, we know nothing
// about the draft and must not write to it.
export function resumeFailed(opts: {
  resuming: boolean;
  listFailed: boolean;
  hasBuffer: boolean;
}): boolean {
  return opts.resuming && opts.listFailed && !opts.hasBuffer;
}

// --- legacy local drafts ------------------------------------------------------

// Drafts written before v1.7 sit in localStorage under the old condition-keyed
// scheme, and nothing lists those any more. Push them up once, so an author
// mid-case when this shipped does not watch their work disappear from the list.
// Runs at most once per browser; a failure leaves the local copy alone so the
// next load can retry.
export async function migrateLegacyDrafts(): Promise<number> {
  try {
    if (localStorage.getItem(LEGACY_MIGRATED_KEY)) return 0;
  } catch {
    return 0; // storage unavailable — nothing to migrate from
  }

  const legacy = listDrafts<FormState>().filter((d) => !d.slug.startsWith(BUFFER_PREFIX));
  if (legacy.length === 0) {
    try { localStorage.setItem(LEGACY_MIGRATED_KEY, "1"); } catch { /* non-fatal */ }
    return 0;
  }

  let moved = 0;
  for (const d of legacy) {
    const refs = refsFromSlug(d.slug);
    // One id for every try, so a lost reply does not make a second draft.
    const id = d.id ?? mintDraftId();
    if (!d.id) patchDraft(d.slug, { id });
    try {
      await api.saveDraft(id, {
        condition_ids: refs,
        form_state: d.state,
        screen_id: d.screen ?? null,
      });
      clearDraft(d.slug);
      moved++;
    } catch {
      // Leave it in place; the next load tries again.
    }
  }
  if (moved === legacy.length) {
    try { localStorage.setItem(LEGACY_MIGRATED_KEY, "1"); } catch { /* non-fatal */ }
  }
  return moved;
}

// --- reading the list ---------------------------------------------------------

export interface UnfinishedCase {
  id: string;
  refs: ConditionRef[];
  state: FormState;
  screenId: string | null;
  updatedAt: string;
}

// Words typed here over the server's version, not sent yet, are the ones that
// open with Continue, so they are the ones listed.
export function toUnfinished(d: CaseDraftDto, owner?: number): UnfinishedCase {
  const buf = owner === undefined ? null : readBuffer(d.id, owner);
  return {
    id: d.id,
    refs: d.condition_ids ?? [],
    state: buf && buf.base === d.updated_at ? buf.state : d.form_state as unknown as FormState,
    screenId: d.screen_id,
    updatedAt: d.updated_at,
  };
}

// Cases only this browser has: begun with no signal, or the sign-in ran out
// before the first save. Without this no page listed them.
export function unsentCases(owner: number | undefined, onServer: CaseDraftDto[]): UnfinishedCase[] {
  if (owner === undefined) return [];
  const prefix = bufferKey("", owner);
  return listDrafts<FormState>()
    .filter((d) => d.slug.startsWith(prefix) && d.refs?.length && !isBlank(d.state))
    .map((d) => ({ id: d.slug.slice(prefix.length), refs: d.refs!, state: d.state, screenId: d.screen || null, updatedAt: d.savedAt }))
    .filter((d) => !onServer.some((r) => r.id === d.id || sameForm(tidy(r.form_state), tidy(d.state))));
}
