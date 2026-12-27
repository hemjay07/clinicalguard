// Authoring shell: owns the shared FormState (drafts, autosave, submit) and
// hosts the two views onto it — the guided flow (default) and the full form.
// Both read/write the same state, so edits in either stay in sync. The right
// sidebar toggles between NSTG source material and a live case preview.

import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams, useNavigate, useParams, Link } from "react-router-dom";
import { api, ApiError } from "../api/client";
import { useFetch } from "../useFetch";
import { PageContainer, ErrorBox, Spinner } from "../components/ui";
import { SourcePanel, sourceSectionsFor } from "../components/SourcePanel";
import { FullForm } from "../components/FullForm";
import { GuidedFlow } from "../components/GuidedFlow";
import { CasePreview } from "../components/CasePreview";
import { NoteLink } from "../components/FeedbackNote";
import {
  mintDraftId, writeBuffer, readBuffer, dropBuffer, localCopy, typedId, resumeFailed,
  writeEditBuffer, readEditBuffer, readStaleEditBuffer, dropEditBuffer,
} from "../drafts";
import { tidy, caseAsForm, sameForm, resolveDraft } from "../versions";
import { recall, remember } from "../storage";
import { TwoVersions } from "../components/TwoVersions";
import { saveLabels } from "../saveState";
import { saveQueue } from "../saveQueue";
import type { SaveKind } from "../saveState";
import { useAuth } from "../AuthContext";
import { decodeConditions } from "../selection";
import {
  EMPTY, toPayload, isBlank,
  normaliseForm, requiredIssues, submitHeading,
} from "../caseForm";
import type { FormState, ValidationIssue } from "../caseForm";
import { screenById, FLOW_STEPS, isValidFlowParam, stepIndexForScreen, groupScreens, bundleScreens, PHASES, phaseSteps, stepFilled, stepTitle } from "../flow";
import { usePageIndex } from "../components/pageIndex";
import type { IndexItem } from "../components/pageIndex";
import type { SourceMaterial, ConditionRef, EvalCaseDetail } from "../types";
import { CADRES } from "../types";
import { getAuthorView, setAuthorView, subscribeAuthorView } from "../authorView";
import type { ViewMode } from "../authorView";

// The server's own copy, when it refused to write over one we had not seen.
const conflictIn = <T,>(e: unknown): T | undefined => (e as { detail?: { conflict?: T } | null }).detail?.conflict;

// Set when the server refused a draft for being too long, or one too many
// (routers/drafts.py). Its message is shown as it is.
interface Refusal { limit: "size" | "count"; message: string }
const refusalIn = (e: unknown): Refusal | null => {
  const d = (e as { detail?: { limit?: Refusal["limit"]; errors?: string[] } | null }).detail;
  return d?.limit && d.errors?.[0] ? { limit: d.limit, message: d.errors[0] } : null;
};

// No answer to a submit does not mean no case: the reply may be what was lost,
// and then the draft is gone too.
const NO_ANSWER =
  "No answer came back. Your case may already be in. Press Submit again before you change anything: it will not be filed twice.";
const NO_ANSWER_EDIT = "No answer came back. Your changes may already be in. Press Submit again.";
const unanswered = (e: unknown): boolean => (e as { status?: number }).status === undefined;

interface SourceEntry { ref: ConditionRef; data: SourceMaterial }

const INTRO_KEY = "cg_guided_intro_seen";
const REVIEW_SCREEN = "3.2";

// One overlay, shown once. It used to be two — a cadre question, then an
// introduction — which meant a first-time author hit two modals before
// reaching a single clinical question. Cadre is a one-line field at the
// bottom of the introduction now, and the whole thing is gone for good once
// the author has seen it and has a cadre on record.
function StartOverlay({ needsCadre, onStart }: {
  needsCadre: boolean;
  onStart: (view: ViewMode, cadre: { cadre: string; other: string | null } | null) => Promise<void>;
}) {
  const [cadre, setCadre] = useState("");
  const [other, setOther] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ready = !needsCadre || (!!cadre && (cadre !== "Other" || !!other.trim()));

  async function start(view: ViewMode) {
    if (!ready || busy) return;
    setBusy(true);
    setError(null);
    try {
      await onStart(view, needsCadre ? { cadre, other: cadre === "Other" ? other.trim() : null } : null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save. Try again.");
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-neutral-900/40 p-4">
      <div className="max-h-full w-full max-w-lg overflow-y-auto rounded-lg bg-white p-7 shadow-xl">
        <h2 className="font-serif text-xl font-semibold text-neutral-900">Authoring, one question at a time</h2>
        <ul className="mt-4 space-y-2.5 text-sm leading-relaxed text-neutral-600">
          <li className="flex gap-2.5"><span className="text-brand-600">•</span>You'll write a clinical question, then mark what a correct answer must include. One question per screen.</li>
          <li className="flex gap-2.5"><span className="text-brand-600">•</span>Move around freely. Everything saves as you go, so you can stop and come back.</li>
          <li className="flex gap-2.5"><span className="text-brand-600">•</span>Stuck? Use the note link under any screen and keep going.</li>
          {/* Phones only: long answers are slow to thumb-type, and every phone
              keyboard has a microphone key. */}
          <li className="flex gap-2.5 sm:hidden"><span className="text-brand-600">•</span>You can speak instead of typing: tap the microphone on your keyboard.</li>
        </ul>

        {needsCadre && (
          <div className="mt-6">
            <label className="cg-label">Your current cadre</label>
            <p className="cg-help -mt-0.5 mb-1.5">Asked once. Reported in the paper as the mix of contributors by grade.</p>
            <select value={cadre} onChange={(e) => setCadre(e.target.value)} className="cg-input w-full">
              <option value="" disabled>Select your cadre…</option>
              {CADRES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            {cadre === "Other" && (
              <input
                type="text"
                autoFocus
                className="cg-input mt-3 w-full"
                placeholder="Please specify"
                value={other}
                onChange={(e) => setOther(e.target.value)}
              />
            )}
          </div>
        )}

        {error && <p className="mt-3 text-sm text-red-600">{error}</p>}

        <div className="mt-6 flex items-center justify-between gap-3">
          <button
            onClick={() => start("form")}
            disabled={!ready || busy}
            className="text-xs font-medium text-neutral-500 transition-colors hover:text-neutral-600 disabled:opacity-40"
          >
            Prefer the full form?
          </button>
          <button onClick={() => start("guided")} disabled={!ready || busy} className="cg-btn-primary px-6 disabled:opacity-50">
            {busy ? "Saving…" : ready ? "Start authoring" : "Choose your cadre to start"}
          </button>
        </div>
      </div>
    </div>
  );
}

export function Authoring() {
  const { user, refresh } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  // Two entry points share this page: /author/compose (new case, conditions
  // via ?conditions=) and /cases/:caseId/edit (editing an existing case —
  // the whole point of building the safety redesign first, so it doesn't
  // get built twice). caseId presence is what distinguishes them.
  const { caseId: caseIdParam } = useParams();
  const isEdit = !!caseIdParam;
  const editCaseId = isEdit ? Number(caseIdParam) : null;

  const editCase = useFetch<EvalCaseDetail | null>(
    () => (editCaseId ? api.evalCase(editCaseId) : Promise.resolve(null)),
    [editCaseId]
  );
  // The case as someone saved it after this page opened it (see submitEdit).
  const [newerCase, setNewerCase] = useState<EvalCaseDetail | null>(null);
  const caseData = newerCase ?? editCase.data;

  const refs: ConditionRef[] = useMemo(() => {
    if (isEdit) {
      const conds = caseData?.expected_response?.conditions ?? [];
      return conds.map((c: { condition_id: number; subtype: string | null }) => ({
        condition_id: c.condition_id,
        subtype: c.subtype ?? null,
      }));
    }
    return decodeConditions(searchParams.get("conditions"));
  }, [isEdit, caseData, searchParams]);
  // Keys the source-material fetch only. Draft identity is the draft id now
  // (ADR-034), so two cases about the same condition are two drafts.
  const slug = useMemo(
    () => refs.map((r) => `${r.condition_id}:${r.subtype ?? ""}`).sort().join("|"),
    [refs]
  );

  // Minted once per compose session and kept in the URL, so a reload — or a
  // response that lands after one — writes to the same row rather than
  // spawning a second draft.
  const draftParam = searchParams.get("draft");
  const [draftId, setDraftId] = useState<string>(() => draftParam || mintDraftId());
  // Whether this visit was asked for a specific existing draft. Captured once,
  // because the id goes into the address below whether or not it was there.
  const [resuming] = useState<boolean>(() => !!draftParam);

  const sources = useFetch<SourceEntry[]>(
    () => Promise.all(refs.map((r) => api.sourceMaterial(r.condition_id, r.subtype).then((data) => ({ ref: r, data })))),
    [slug]
  );

  // A resumed draft starts from anything typed last time before it had loaded.
  const [form, setForm] = useState<FormState>(() => {
    const typed = resuming ? readBuffer(typedId(draftId), user?.id) : null;
    return typed ? { ...EMPTY, ...typed.state } : EMPTY;
  });
  const local = useMemo(() => localCopy(draftId, user?.id), [draftId, user?.id]);
  const formRef = useRef(form);
  formRef.current = form;
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [saveKind, setSaveKind] = useState<SaveKind>("none");
  // A draft we were asked to resume but know nothing about: see the effect below.
  const [loadFailed, setLoadFailed] = useState(false);
  const [loadTry, setLoadTry] = useState(0);
  // Bumped when the network comes back, to push a device-only draft up.
  const [retryTick, setRetryTick] = useState(0);
  const [loadedDraftAt, setLoadedDraftAt] = useState<string | null>(null);
  const [issues, setIssues] = useState<ValidationIssue[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const sendingRef = useRef(false);
  const [showPanel, setShowPanel] = useState(() => recall("session", "cg_show_source") !== "0");
  const [mobileOpen, setMobileOpen] = useState(false);
  const [activeTab, setActiveTab] = useState(0);
  const [loadedDraft, setLoadedDraft] = useState(false);
  // Draft saves are sent one at a time. latestRef names what is on screen now,
  // so a late reply about older text cannot discard the copy of newer text.
  const [queue] = useState(saveQueue);
  const latestRef = useRef("");
  const aliveRef = useRef(true);
  useEffect(() => {
    aliveRef.current = true;
    return () => { aliveRef.current = false; };
  }, []);
  // The server version the form is built on, what that version says, and the
  // saves sent since that have had no answer.
  const baseRef = useRef<string | null>(null);
  const ackRef = useRef<FormState | null>(null);
  const sentRef = useRef<FormState[]>([]);
  // A submit went out and no draft has been saved since, so the case may be in.
  const postedRef = useRef(false);
  // Two versions of a draft, waiting for the doctor: nothing is saved meanwhile.
  const [conflict, setConflict] = useState<{ other: FormState; at: string | null; copyId: string } | null>(null);
  const conflictRef = useRef(false);
  const [choosing, setChoosing] = useState(false);
  const [choiceFailed, setChoiceFailed] = useState<boolean | string>(false);
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  // Unsubmitted edits to a case that has since been saved elsewhere.
  const [oldEdits, setOldEdits] = useState<FormState | null>(null);
  // Those edits, when they were on screen as the news came: storage may have refused them.
  const refusedRef = useRef<FormState | null>(null);

  const holdConflict = (other: FormState, at: string | null) => {
    conflictRef.current = true;
    setConflict({ other, at, copyId: mintDraftId() });
  };
  const [sidebarTab, setSidebarTab] = useState<"source" | "preview">(() =>
    recall("session", "cg_sidebar_tab") === "preview" ? "preview" : "source");
  const [view, setView] = useState<ViewMode>(getAuthorView);
  const [introSeen, setIntroSeen] = useState(() => !!recall("local", INTRO_KEY));

  // The switch also lives in the nav hamburger on a phone (see authorView.ts).
  useEffect(() => subscribeAuthorView(setView), []);

  // Guided-flow position lives in the URL (?screen=2.3) so a specific question
  // can be shared for review. Invalid/absent falls back to the first screen.
  const screenParam = searchParams.get("screen");
  // Accepts both a step id ("2.more") and any individual question id ("2.5") —
  // optional-question deep links still resolve, into their group. See flow.ts.
  const screenId = screenParam && isValidFlowParam(screenParam) ? screenParam : FLOW_STEPS[0].id;
  const goTo = (id: string) => {
    setSearchParams((prev) => {
      const p = new URLSearchParams(prev);
      p.set("screen", id);
      return p;
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const setViewMode = (v: ViewMode) => { setView(v); setAuthorView(v); };

  useEffect(() => { remember("session", "cg_show_source", showPanel ? "1" : "0"); }, [showPanel]);
  useEffect(() => { remember("session", "cg_sidebar_tab", sidebarTab); }, [sidebarTab]);

  // One analytics tag per internal screen id, so drop-off is measurable per
  // question rather than per page. A no-op wherever Clarity isn't loaded.
  useEffect(() => {
    if (view !== "guided") return;
    window.clarity?.("set", "cg_screen", screenId);
  }, [screenId, view]);

  // Which version of the case the edits below are being made to. A buffer
  // stamped with a different one came from a copy the server has since moved
  // past, so it is not restored.
  const editBase = caseData ? (caseData.updated_at ?? caseData.submitted_at ?? "") : "";

  // Edit mode: seed the form from the fetched case once it arrives — or from
  // unsubmitted edits to this same version, kept on this device. Until 26 Dec
  // 2026 nothing was kept: a reload, a closed tab or a crash during an edit
  // threw the changes away while the header said "No unsaved changes".
  useEffect(() => {
    if (!isEdit) return;
    if (!caseData) return;
    const server = caseAsForm(caseData);
    const buffered = editCaseId !== null ? readEditBuffer(editCaseId, editBase) : null;
    const stale = !buffered && editCaseId !== null ? readStaleEditBuffer(editCaseId, editBase) ?? refusedRef.current : null;
    setForm(buffered ? normaliseForm(buffered) : server);
    if (buffered) setSaveKind("edits");
    setActiveTab(0);
    // Until the doctor picks, the edit buffer is left exactly as it is.
    if (stale && !sameForm(tidy(stale), server)) setOldEdits(tidy(stale));
    else setLoadedDraft(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isEdit, caseData]);

  // Keep every edit to a submitted case on this device until it is submitted.
  useEffect(() => {
    if (!isEdit || !loadedDraft || editCaseId === null || !caseData || !editBase) return;
    if (sameForm(form, caseAsForm(caseData))) {
      dropEditBuffer(editCaseId);
      if (saveKind === "edits" || saveKind === "unsaved") setSaveKind("none");
      return;
    }
    const held = writeEditBuffer(editCaseId, form, editBase) !== null;
    setSaveKind(held ? "edits" : "unsaved");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form, isEdit, loadedDraft, editBase]);

  // Create mode: resume the draft, server first (ADR-034). A local buffer that
  // differs is used only when it was typed over the version the server still
  // holds; otherwise both are kept and the author picks (versions.ts).
  useEffect(() => {
    if (isEdit) return;
    let cancelled = false;

    (async () => {
      let server: { state: object; at: string } | null = null;
      let listFailed = false;
      try {
        const rows = await api.listDrafts();
        const row = rows.find((r) => r.id === draftId);
        if (row) server = { state: row.form_state, at: row.updated_at };
      } catch {
        // Offline or signed out: fall back to whatever the buffer holds.
        listFailed = true;
      }
      if (cancelled) return;

      // A copy kept by the site before this one names no author. It is ours only
      // if the draft is on our list; else it may be another doctor's on this phone.
      local.ownOnly(!server);
      const buf = local.read();
      // Asked for a draft we could not read and have no local copy of: show
      // that, and write nothing. Opening an empty form here let the first word
      // typed overwrite the whole draft on the next autosave, and the server
      // keeps no older copy.
      if (resumeFailed({ resuming, listFailed, hasBuffer: !!buf })) {
        setLoadFailed(true);
        return;
      }
      setLoadFailed(false);
      // Fetching is asynchronous and on a cold backend can take most of a
      // minute, so whatever is in the form by now is the author's own typing.
      const typed = formRef.current;
      const result = resolveDraft({ server, listFailed, buf, typed });
      const onServer = !!server && sameForm(result.form, tidy(server.state));
      baseRef.current = result.base;
      ackRef.current = server ? tidy(server.state) : null;
      sentRef.current = (buf?.sent ?? []).map(tidy);
      formRef.current = result.form;
      setForm(result.form);
      if (result.other) holdConflict(result.other, result.base);

      // Store the outcome before dropping what it was made from. While two
      // versions wait, no base: a reload must ask again.
      const screen = buf?.screen ?? screenId;
      if (onServer && !result.other) local.drop();
      else if (!isBlank(result.form)) {
        local.write(result.form, screen, refs, result.other ? null : result.base, sentRef.current);
      }
      dropBuffer(typedId(draftId), user?.id);

      const stamp = server?.at ?? buf?.savedAt ?? null;
      setSavedAt(stamp);
      setSaveKind(onServer ? "auto" : isBlank(result.form) ? "none" : "local");
      setLoadedDraftAt(resuming && (server || buf) && !isBlank(result.form) ? stamp : null);
      setLoadedDraft(true);
      setActiveTab(0);
    })();

    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isEdit, draftId, slug, loadTry]);

  // The draft id belongs in the address from the start, not only once a save
  // has succeeded. A doctor who starts a case on a dead connection and reloads
  // used to come back to a brand-new id, with the text they wrote left in this
  // browser under an id nothing links to. Checked on every address change: a
  // jump to another screen can be built from the address as it was before.
  useEffect(() => {
    if (isEdit || searchParams.get("draft") === draftId) return;
    setSearchParams((prev) => {
      const p = new URLSearchParams(prev);
      p.set("draft", draftId);
      return p;
    }, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isEdit, draftId, searchParams]);

  // A draft held only in this browser is retried when the connection comes
  // back, and every 15 seconds, rather than waiting for the next keystroke. One
  // that is too long would only be refused again, so it waits for a change.
  useEffect(() => {
    if ((saveKind !== "local" && saveKind !== "unsaved") || refusal?.limit === "size") return;
    const bump = () => setRetryTick((n) => n + 1);
    window.addEventListener("online", bump);
    const iv = window.setInterval(bump, 15000);
    return () => { window.removeEventListener("online", bump); window.clearInterval(iv); };
  }, [saveKind, refusal?.limit]);

  // Autosave: buffer immediately, PUT on a debounce.
  //
  // An untouched visit leaves nothing behind. This effect fires once on load
  // with a pristine form, so without the guard, merely opening a condition and
  // backing out created a draft the author never started, and made the header
  // claim "Saved" with nothing typed. The server repeats the check.
  useEffect(() => {
    if (isEdit) return;
    if (!loadedDraft) {
      // Kept from the first key, while the server is still waking. For a resumed
      // draft under its own name: a part of it must not pass for the whole.
      if (!isBlank(form)) writeBuffer(resuming ? typedId(draftId) : draftId, form, screenId, user?.id, undefined, undefined, resuming ? undefined : refs);
      return;
    }
    if (conflictRef.current) return;
    if (isBlank(form)) {
      queue.cancel();
      latestRef.current = "";
      local.drop();
      setSavedAt(null);
      setSaveKind("none");
      setRefusal(null);
      return;
    }

    // Synchronous, so a crash in the next second loses nothing.
    const held = local.write(form, screenId, refs, baseRef.current, sentRef.current);
    const sent = JSON.stringify([form, screenId]);
    latestRef.current = sent;
    // "Saved" is about these words, so it goes as soon as they are not the ones the server has.
    if (saveKind === "auto" && !(ackRef.current && sameForm(ackRef.current, form))) setSaveKind("none");

    const t = setTimeout(async () => {
      try {
        const saved = await queue.push(() => sendDraft(form, screenId));
        if (!saved || !aliveRef.current) return;
        if (latestRef.current !== sent) {
          // Newer words are waiting; record what they were typed over.
          local.patch({ base: saved.updated_at, sent: [] });
          return;
        }
        setSavedAt(saved.updated_at);
        setSaveKind("auto");
        setRefusal(null);
        // Server is level with the buffer, so the buffer has done its job.
        local.drop();
      } catch (e) {
        // The buffer still holds it (unless storage refused), and it is in the
        // address, so a reload finds it. Say so plainly rather than claiming it
        // is saved, and let the retry effect above try again without waiting
        // for a keystroke.
        const limit = refusalIn(e);
        if (limit) {
          // The server does not have this one, so it is not kept a second time.
          sentRef.current = sentRef.current.filter((s) => s !== form);
          local.patch({ sent: sentRef.current });
        }
        if (!latestRef.current) return;
        setRefusal(limit);
        setSaveKind(held ? "local" : "unsaved");
      }
    }, 1500);

    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form, screenId, loadedDraft, retryTick, conflict]);

  // The server refuses to write over, or submit past, a version we have not
  // seen, and sends it back. True if that version is our own words, or says what
  // we last knew it said: the request can go again. Otherwise the doctor is asked.
  function seenBefore(theirs: { form_state: object; updated_at: string }): boolean {
    const other = tidy(theirs.form_state);
    const known = [formRef.current, ...sentRef.current, ...(ackRef.current ? [ackRef.current] : [])];
    if (known.some((k) => sameForm(k, other))) {
      baseRef.current = theirs.updated_at;
      return true;
    }
    if (aliveRef.current) holdConflict(other, theirs.updated_at);
    return false;
  }

  // One save, run inside the queue.
  async function sendDraft(state: FormState, screen: string) {
    // Never send after leaving the page: the sign-in may have changed.
    if (!aliveRef.current || conflictRef.current) return undefined;
    // The server has these very words, as a draft or, if a submit's reply was
    // lost, as a case. Sending them again would bring the draft of that case back.
    if (postedRef.current && baseRef.current && ackRef.current && !sentRef.current.length && sameForm(ackRef.current, state)) {
      return { updated_at: baseRef.current };
    }
    const put = () => api.saveDraft(draftId, {
      condition_ids: refs, form_state: state, screen_id: screen, base_updated_at: baseRef.current,
    });
    // Each text once, and none while the browser says it is offline: retries
    // must not push out the one save that did land with its reply lost.
    if (globalThis.navigator?.onLine !== false) {
      sentRef.current = [...sentRef.current.filter((s) => !sameForm(s, state)), state].slice(-5);
    }
    local.patch({ sent: sentRef.current });
    let saved;
    try {
      saved = await put();
    } catch (e) {
      // Another author's draft: the phone changed hands and the address still
      // names it. Carry on under an id of our own.
      if ((e as { status?: number }).status === 404 && aliveRef.current) {
        const fresh = mintDraftId();
        writeBuffer(fresh, formRef.current, screen, user?.id, null, [], refs);
        local.drop();
        setDraftId(fresh);
        return undefined;
      }
      const theirs = conflictIn<{ form_state: object; updated_at: string }>(e);
      if (!theirs) throw e;
      if (!seenBefore(theirs)) return undefined;
      saved = await put();
    }
    baseRef.current = saved.updated_at;
    ackRef.current = state;
    sentRef.current = [];
    postedRef.current = false;
    return saved;
  }

  // Two versions of a draft. The one not picked is saved as its own unfinished
  // case first, so picking never throws words away.
  async function choose(keepMine: boolean) {
    if (!conflict || choosing) return;
    const loser = keepMine ? conflict.other : formRef.current;
    setChoosing(true);
    setChoiceFailed(false);
    try {
      if (!isBlank(loser)) {
        await api.saveDraft(conflict.copyId, { condition_ids: refs, form_state: loser, screen_id: screenId });
      }
    } catch (e) {
      setChoiceFailed(refusalIn(e)?.message ?? true);
      setChoosing(false);
      return;
    }
    baseRef.current = conflict.at;
    ackRef.current = conflict.other;
    sentRef.current = [];
    if (keepMine) local.write(formRef.current, screenId, refs, conflict.at);
    else {
      local.drop();
      setForm(conflict.other);
    }
    conflictRef.current = false;
    setConflict(null);
    setChoosing(false);
  }

  const set = (patch: Partial<FormState>) => setForm((prev) => ({ ...prev, ...patch }));
  const toggleArchetype = (value: string) =>
    setForm((prev) => ({ ...prev, archetypes: prev.archetypes.includes(value) ? prev.archetypes.filter((x) => x !== value) : [...prev.archetypes, value] }));

  function discardDraft() {
    // The one destructive control on this page, always confirm.
    if (!window.confirm("Discard this draft and start fresh? Everything entered for this case will be cleared.")) return;
    latestRef.current = "";
    postedRef.current = false;
    local.drop();
    // After any save still on its way, or that save would bring the draft back.
    // Refused if it was saved elsewhere since: that version stays in the list.
    queue.after(() => api.deleteDraft(draftId, baseRef.current)).catch(() => { /* still in the unfinished list */ });
    setForm(EMPTY); setSavedAt(null); setSaveKind("none"); setLoadedDraftAt(null);
  }

  const fmtTime = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });
  // Full detail lives in the tooltip; the visible indicator is just a dot and
  // a word — "is it saved?" is binary, the timestamp is noise mid-flow.
  const labels = saveLabels(saveKind, savedAt, isEdit, fmtTime);
  const saveIndicator = refusal && saveKind === "local" ? refusal.message : labels.long;
  const saveShort = labels.short;
  const saveDot = labels.warn ? "bg-amber-500" : saveKind === "none" && !isEdit ? "bg-neutral-300" : "bg-brand-500";

  const names = useMemo(() => (sources.data ?? []).map((s) => s.data.condition.name), [sources.data]);

  // Name the tab after the case being written. Physicians author in gaps
  // between clinics with a dozen tabs open, and a half-written case they
  // cannot find again is a case that never gets finished.
  useEffect(() => {
    const label = names.length ? names.join(", ") : null;
    document.title = label ? `${label} · ClinicalGuard` : "ClinicalGuard";
    return () => { document.title = "ClinicalGuard"; };
  }, [names]);

  // draft_id rides along so a successful submit retires the draft it came
  // from, instead of leaving a finished case in the unfinished list.
  const payload = useMemo(
    () => ({ ...toPayload(form, refs), draft_id: isEdit ? null : draftId }),
    [form, refs, isEdit, draftId]
  );

  // Where a friction note would land: flow position (guided screen or full
  // form) plus which case, so repeated confusions map back to a screen/field.
  const currentScreen = screenById(screenId);
  const currentStep = FLOW_STEPS[stepIndexForScreen(screenId)];
  const crumb = currentScreen?.crumb
    ?? (currentStep?.kind === "bundle" ? currentStep.bundle.crumb : currentStep?.kind === "enrichment" ? "More detail" : "?");
  const noteContext =
    (isEdit ? `edit case ${editCaseId} · ` : "") +
    (view === "guided" ? `screen ${screenId} (${crumb})` : "full form");

  // On desktop the margin carries the case outline: the three phases, and the current phase's steps with
  // whether each is answered; any step is one click away. The full form lists its three sections instead.
  // goTo writes ?screen= with a functional update, so a closure from an earlier render still jumps correctly.
  const outline = useMemo<IndexItem[]>(() => {
    if (view !== "guided") return PHASES.map((p) => ({ id: `form-s${p.n}`, label: p.title }));
    return PHASES.flatMap((p) => {
      const steps = phaseSteps(p.n);
      const head: IndexItem = { id: `phase-${p.n}`, label: p.title, onSelect: () => goTo(steps[0].id), current: p.n === currentStep.phase };
      if (p.n !== currentStep.phase) return [head];
      return [head, ...steps.map((st): IndexItem => ({ id: st.id, label: stepTitle(st), level: 1, filled: stepFilled(st, form), onSelect: () => goTo(st.id) }))];
    });
  }, [view, currentStep, form]); // eslint-disable-line react-hooks/exhaustive-deps
  usePageIndex(outline, view === "guided" ? currentStep.id : null);

  // Which guideline section the panel should be showing. A grouped step takes
  // the mapping of the first question inside it.
  const panelKind = view !== "guided"
    ? null
    : currentScreen?.kind
      ?? (currentStep?.kind === "enrichment" ? groupScreens(currentStep.groups[0])[0]?.kind ?? null
        : currentStep?.kind === "bundle" ? bundleScreens(currentStep.bundle)[0]?.kind ?? null : null);
  const openSections = useMemo(() => sourceSectionsFor(panelKind), [panelKind]);

  // The required answers, live — so the full form shows what is still needed
  // before Submit is pressed, the same signal the guided review screen gives.
  const outstandingRequired = requiredIssues(form);
  const serverErrors = issues.filter((i) => i.screenId === null);

  async function startAuthoring(v: ViewMode, cadre: { cadre: string; other: string | null } | null) {
    if (cadre) {
      await api.setCadre(cadre.cadre, cadre.other);
      await refresh();
    }
    remember("local", INTRO_KEY, "1");
    setIntroSeen(true);
    if (v !== view) setViewMode(v);
  }

  // A new case. A draft saved elsewhere since this page last saw it is never
  // submitted past: undefined means the doctor is being asked which to keep.
  async function sendCase() {
    if (!aliveRef.current || conflictRef.current) return undefined;
    postedRef.current = true;
    const post = () => api.createEvalCase({ ...payload, draft_updated_at: baseRef.current });
    try {
      return await post();
    } catch (e) {
      const theirs = conflictIn<{ form_state: object; updated_at: string }>(e);
      if (!theirs) throw e;
      return seenBefore(theirs) ? await post() : undefined;
    }
  }

  // An edit. If the case was saved elsewhere since this page opened it, that
  // version becomes the one on the page and these edits wait for a choice.
  async function submitEdit(caseId: number) {
    try {
      return await api.updateEvalCase(caseId, { ...payload, base_updated_at: editBase });
    } catch (e) {
      const theirs = conflictIn<EvalCaseDetail>(e);
      if (!theirs) throw e;
      refusedRef.current = form;
      setLoadedDraft(false);
      setNewerCase(theirs);
      return undefined;
    }
  }

  async function submit() {
    if (sendingRef.current) return;
    // No client-side gating (v1.3.1 §4) except the four questions that must be
    // actively answered: the ask, when to call for help, provenance (ADR-033)
    // and harm (ADR-029). All are checked together (requiredIssues) so the author sees every remaining
    // answer at once, not one per failed submit, and neither round-trips to the
    // server unresolved.
    const problems = requiredIssues(form);
    if (problems.length > 0) {
      setIssues(problems);
      if (view === "guided") goTo(problems[0].screenId!);
      else window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    setIssues([]);
    sendingRef.current = true;
    setSubmitting(true);
    try {
      if (isEdit && editCaseId) {
        const updated = await submitEdit(editCaseId);
        if (!updated) return;
        setSaveKind("submitted"); setSavedAt(new Date().toISOString());
        // Another tab's edits to this case may be in its place.
        const kept = readEditBuffer(editCaseId, editBase);
        if (kept && sameForm(kept, form)) dropEditBuffer(editCaseId);
        navigate(`/cases/${editCaseId}`, { state: { updated: true, warnings: updated.warnings } });
      } else {
        // After any save still on its way: it would look like another device's
        // version, or land last and bring the draft back.
        const created = await queue.after(sendCase);
        if (!created) return;
        aliveRef.current = false; // nor may one still waiting on its timer
        setSaveKind("submitted"); setSavedAt(new Date().toISOString());
        queue.cancel();
        local.drop();
        // Land the author on their own case, with a success banner (and any
        // server warnings) — not on an anonymous list.
        navigate(`/cases/${created.id}`, { state: { submitted: true, warnings: created.warnings } });
      }
    } catch (e) {
      setRetryTick((n) => n + 1); // a save set aside for the submit goes after all
      if (e instanceof ApiError && e.detail && typeof e.detail === "object" && "errors" in (e.detail as any))
        setIssues(((e.detail as any).errors as string[]).map((m) => ({ message: m, screenId: null })));
      else if (unanswered(e)) setIssues([{ message: isEdit ? NO_ANSWER_EDIT : NO_ANSWER, screenId: null, noAnswer: true }]);
      else setIssues([{ message: e instanceof Error ? e.message : "Submission failed." , screenId: null }]);
      if (view === "guided") goTo(REVIEW_SCREEN);
      else window.scrollTo({ top: 0, behavior: "smooth" });
    } finally {
      sendingRef.current = false;
      setSubmitting(false);
    }
  }

  if (isEdit && editCase.loading) {
    return <PageContainer><Spinner label="Loading case…" /></PageContainer>;
  }
  if (isEdit && editCase.error) {
    return <PageContainer><ErrorBox message={editCase.error} /></PageContainer>;
  }
  if (isEdit && editCase.data && editCase.data.author_user_id !== user?.id) {
    return (
      <PageContainer>
        <ErrorBox message="You can only edit your own cases." />
        <Link to={`/cases/${editCaseId}`} className="cg-link mt-3 inline-block">← Back to case</Link>
      </PageContainer>
    );
  }
  if (conflict) {
    return (
      <TwoVersions
        sentence="This case was changed in two places. Pick the one to go on with. The other stays in your unfinished cases."
        first="Keep what I wrote here" second="Keep the other version"
        onFirst={() => choose(true)} onSecond={() => choose(false)}
        busy={choosing} failed={choiceFailed}
      />
    );
  }
  if (oldEdits) {
    return (
      <TwoVersions
        sentence="You changed this case here, and it was also changed somewhere else. If you open yours and submit it, it replaces the other version."
        first="Open my changes" second="Discard my changes"
        onFirst={() => { setForm(oldEdits); setSaveKind("edits"); setOldEdits(null); setLoadedDraft(true); }}
        onSecond={() => { dropEditBuffer(editCaseId!); setOldEdits(null); setLoadedDraft(true); }}
      />
    );
  }
  // Asked to resume a draft we could not read. Showing an empty form here
  // would let the next keystroke overwrite it, so the author gets the truth
  // and a retry instead.
  if (loadFailed) {
    return (
      <PageContainer>
        <ErrorBox message="This unfinished case did not load, so we have not opened it. Check your connection and try again." />
        <div className="mt-3 flex items-center gap-4">
          <button onClick={() => { setLoadFailed(false); setLoadTry((n) => n + 1); }} className="cg-btn-primary px-4 py-1.5 text-sm">
            Try again
          </button>
          <Link to="/author" className="cg-link">← Your unfinished cases</Link>
        </div>
      </PageContainer>
    );
  }
  if (refs.length === 0) {
    return (
      <PageContainer>
        <ErrorBox message="No conditions selected." />
        <Link to="/author" className="cg-link mt-3 inline-block">← Choose conditions</Link>
      </PageContainer>
    );
  }

  const sourceArea = (
    <div className="flex h-full flex-col">
      {/* Sidebar mode switch: NSTG source material vs live case preview. */}
      <div className="flex gap-1 border-b border-neutral-300 bg-neutral-100 p-1.5">
        {([["source", "NSTG guideline"], ["preview", "Case preview"]] as const).map(([key, label]) => (
          <button key={key} onClick={() => setSidebarTab(key)}
            className={`flex-1 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              sidebarTab === key ? "bg-white text-brand-700 shadow-sm ring-1 ring-neutral-200" : "text-neutral-500 hover:bg-neutral-100"
            }`}>
            {label}
          </button>
        ))}
      </div>

      {sidebarTab === "preview" ? (
        <div className="min-h-0 flex-1">
          <CasePreview
            form={form}
            screenId={view === "guided" ? screenId : null}
            onJump={(id) => { if (view !== "guided") setViewMode("guided"); goTo(id); setMobileOpen(false); }}
          />
        </div>
      ) : (
        <>
          {(sources.data?.length ?? 0) > 1 && (
            <div className="flex flex-wrap gap-1 border-b border-neutral-200 bg-neutral-50 px-2 pt-2">
              {(sources.data ?? []).map((s, i) => (
                <button key={s.ref.condition_id} onClick={() => setActiveTab(i)}
                  className={`rounded-t px-3 py-1.5 text-xs font-medium transition-colors ${i === activeTab ? "bg-white text-brand-700 ring-1 ring-neutral-200" : "text-neutral-500 hover:bg-neutral-100"}`}>
                  {s.data.condition.name}
                </button>
              ))}
            </div>
          )}
          <div className="min-h-0 flex-1">
            <SourcePanel
              data={sources.data?.[activeTab]?.data ?? null}
              loading={sources.loading}
              error={sources.error}
              openSections={openSections}
              resetKey={`${activeTab}:${panelKind ?? "none"}`}
            />
          </div>
        </>
      )}
    </div>
  );

  // Room for the fixed phone navigation bar, so the note link below the card
  // stays reachable and nothing sits under the primary action.
  return (
    <div className="relative mx-auto flex w-full max-w-7xl gap-6 px-4 py-5 pb-28 sm:px-6 lg:mx-0 lg:px-10 lg:py-8 lg:pb-8">
      <div className={showPanel ? "w-full lg:w-[60%]" : "mx-auto w-full max-w-3xl"}>
        {/* Sticky header bar */}
        <div className="sticky top-0 z-20 mb-5 flex items-center justify-between gap-3 border-b border-neutral-300 bg-neutral-100/95 px-1 py-3 backdrop-blur">
          <div className="min-w-0">
            <h1 className="truncate font-serif text-lg font-medium text-neutral-900 lg:text-xl">{names.length ? names.join(", ") : "Loading…"}</h1>
            {/* The one line under the title is the draft state (with its only
                escape hatch), not the user's own name — they know who they are. */}
            {!isEdit && resuming && !loadedDraft && (
              <p className="truncate text-xs text-neutral-500" role="status">Opening your unfinished case…</p>
            )}
            {loadedDraftAt && (
              <p className="truncate text-xs text-neutral-500">
                Resumed draft from {fmtTime(loadedDraftAt)}{" · "}
                <button onClick={discardDraft} className="underline underline-offset-2 hover:text-neutral-600">
                  discard and start fresh
                </button>
              </p>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-3">
            {/* View switch: guided (default) vs full form. On a phone this
                lives in the nav hamburger instead — there is no room for it
                beside the condition name. */}
            <div className="hidden rounded-lg border border-neutral-200 bg-white p-0.5 lg:flex">
              {([["guided", "Guided"], ["form", "Full form"]] as const).map(([key, label]) => (
                <button key={key} onClick={() => setViewMode(key)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                    view === key ? "bg-brand-700 text-white" : "text-neutral-500 hover:bg-neutral-100"
                  }`}>
                  {label}
                </button>
              ))}
            </div>
            {/* Normally desktop-only noise; when the work is not where the
                author would assume, it shows on a phone too. */}
            <span
              className={`items-center gap-1.5 text-xs sm:flex ${labels.warn ? "flex text-amber-700" : "hidden text-neutral-500"}`}
              title={saveIndicator}
            >
              <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${saveDot}`} />{saveShort}
            </span>
            <button onClick={() => setShowPanel((s) => !s)} className="cg-btn-ghost hidden px-2 py-1 text-xs lg:inline-flex">{showPanel ? "Hide source" : "Show source"}</button>
          </div>
        </div>

        {refusal && (
          <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800" role="alert">{refusal.message}</div>
        )}

        {view === "form" && outstandingRequired.length > 0 && (
          <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
            <p className="mb-1 font-medium">
              {outstandingRequired.length === 1
                ? "One answer is needed before you can submit:"
                : `${outstandingRequired.length} answers are needed before you can submit:`}
            </p>
            <ul className="list-disc space-y-0.5 pl-5">{outstandingRequired.map((iss, i) => <li key={i}>{iss.message}</li>)}</ul>
          </div>
        )}

        {view === "form" && serverErrors.length > 0 && (
          <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            <p className="mb-1 font-medium">{submitHeading(serverErrors)}</p>
            <ul className="list-disc space-y-0.5 pl-5">{serverErrors.map((iss, i) => <li key={i}>{iss.message}</li>)}</ul>
          </div>
        )}

        {/* Nothing typed while a submit is on its way would be in it, and the
            page is left when it lands. */}
        <fieldset disabled={submitting} className="min-w-0">
        {view === "guided" ? (
          <GuidedFlow
            form={form} set={set}
            screenId={screenId} goTo={goTo}
            toggleArchetype={toggleArchetype}
            onSubmit={submit} submitting={submitting} issues={issues}
            onOpenSource={() => setMobileOpen(true)}
          />
        ) : (
          <FullForm
            form={form} set={set}
            toggleArchetype={toggleArchetype}
            onSubmit={submit} submitting={submitting}
            onOpenSource={() => setMobileOpen(true)}
          />
        )}
        </fieldset>

        {/* In the document flow (not floating) so it can never cover content
            on mobile; context tracks the current screen/view. */}
        <div className="mt-4 px-1">
          <NoteLink flow="authoring" context={noteContext} />
        </div>
      </div>

      {showPanel && (
        <aside className="sticky top-8 hidden h-[calc(100vh-4rem)] w-[40%] overflow-hidden rounded border border-neutral-300 bg-white shadow-[0_40px_80px_-56px_rgba(60,45,20,.5)] lg:block">
          {sourceArea}
        </aside>
      )}

      {/* One overlay, once: the introduction, carrying the cadre question for
          an author who hasn't answered it. */}
      {user && (!introSeen || !user.cadre) && (
        <StartOverlay needsCadre={!user.cadre} onStart={startAuthoring} />
      )}

      <div className={`fixed inset-0 z-40 transform bg-white transition-transform duration-200 ease-out lg:hidden ${mobileOpen ? "translate-x-0" : "translate-x-full"}`}>
        <div className="flex h-full flex-col">
          <button onClick={() => setMobileOpen(false)} className="cg-btn-ghost m-2 self-end">✕ Close</button>
          <div className="min-h-0 flex-1">{sourceArea}</div>
        </div>
      </div>
    </div>
  );
}
