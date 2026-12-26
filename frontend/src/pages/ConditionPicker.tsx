import { useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../api/client";
import { useFetch } from "../useFetch";
import { PageContainer, Spinner, ErrorBox } from "../components/ui";
import { NoteLink } from "../components/FeedbackNote";
import { DraftList, DraftsUnavailable, useDrafts } from "../components/DraftList";
import { encodeConditions } from "../selection";
import type { SelectedCondition } from "../types";

// No subtype selector here (PRD v1.3.1 §2): the NSTG "subtype" field is
// overloaded with document-structure headings ("Signs", "General"), and in
// practice the clinical variant is expressed in the query and ground truth,
// not at selection time. Headings remain as grouping inside the source panel.
export function ConditionPicker() {
  const { data, error, loading } = useFetch(() => api.listConditions(), []);
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const [selected, setSelected] = useState<SelectedCondition[]>([]);
  // Search first: the full list opens only on request, so the first screen is
  // one box, not 200 rows (v1, Dec 2026).
  const [browse, setBrowse] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const { drafts, remove, failed, reload } = useDrafts();

  const filtered = useMemo(() => {
    if (!data) return [];
    const needle = q.trim().toLowerCase();
    return (needle ? data.filter((c) => c.name.toLowerCase().includes(needle)) : data).slice(0, 200);
  }, [data, q]);

  const selectedIds = useMemo(() => new Set(selected.map((s) => s.condition_id)), [selected]);

  function addCondition(id: number, name: string) {
    if (selectedIds.has(id)) return;
    setSelected((prev) => [...prev, { condition_id: id, name, subtype: null }]);
    // Clear the search once a condition is added, so the list does not then say nothing matches.
    setQ("");
  }
  function removeCondition(id: number) {
    setSelected((prev) => prev.filter((s) => s.condition_id !== id));
  }

  function proceed() {
    if (selected.length === 0) return;
    const refs = selected.map((s) => ({ condition_id: s.condition_id, subtype: null }));
    navigate(`/author/compose?conditions=${encodeConditions(refs)}`);
  }

  return (
    <PageContainer>
      <h1 className="cg-page-title">Write a case</h1>
      {/* Testers read "select one or more conditions" as "author one case per
          condition", and produced thin single-condition cases for what was
          clinically one presentation. The copy now says the quiet part. */}
      <p className="cg-page-lede">
        Which condition is your case about? If it involves more than one (say, TB with HIV
        co-infection), add each of them, so the guideline for every one sits beside you as you
        write. You're writing one case, not one per condition.
      </p>

      {/* An author arriving here to start a case is often the same author who
          already began one and lost it. Show the unfinished ones before the
          condition list, so picking a condition isn't the only way forward. */}
      {failed && selected.length === 0 && (
        <div className="mt-5"><DraftsUnavailable onRetry={reload} /></div>
      )}
      {drafts.length > 0 && selected.length === 0 && (
        <div className="mt-5">
          <DraftList drafts={drafts} remove={remove} />
          <p className="cg-page-kicker mt-6">Or start a new case</p>
        </div>
      )}

      {/* Selected chips */}
      {selected.length > 0 && (
        <div className="cg-paper-card mt-6 max-w-xl">
          <div className="cg-page-kicker">
            Your case covers:
          </div>
          <div className="space-y-2">
            {selected.map((s) => (
              <div key={s.condition_id} className="flex flex-wrap items-center gap-2 border-b border-neutral-300 py-2.5">
                <span className="font-serif text-lg font-medium text-neutral-900">{s.name}</span>
                <button
                  onClick={() => removeCondition(s.condition_id)}
                  className="ml-auto flex h-9 w-9 items-center justify-center rounded text-sm text-neutral-500 hover:bg-neutral-100"
                  aria-label={`Remove ${s.name}`}
                >
                  ✕
                </button>
              </div>
            ))}
          </div>
          {/* Each on its own row: both are inline-level, so without `block`
              the link and the primary button share a line and collide. */}
          <button
            onClick={() => { setQ(""); searchRef.current?.focus(); }}
            className="mt-3 block text-sm font-medium text-brand-700 underline underline-offset-2 hover:no-underline"
          >
            + add another condition it involves
          </button>
          <button
            onClick={proceed}
            className="cg-btn-primary mt-5 px-6 py-3 text-base"
          >
            Start this case →
          </button>
        </div>
      )}

      <input
        ref={searchRef}
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search conditions… (e.g. Malaria)"
        className="cg-input mt-6 h-12 max-w-xl text-base"
      />

      {loading && <div className="mt-6"><Spinner /></div>}
      {error && <div className="mt-6"><ErrorBox message={error} /></div>}

      {data && !q.trim() && !browse && (
        <button type="button" onClick={() => setBrowse(true)} className="mt-3 block text-sm font-medium text-brand-700 underline underline-offset-2 hover:no-underline">
          Browse all {data.length} conditions
        </button>
      )}
      {/* A chosen condition is shown once, in "Your case covers", not again here. */}
      {data && (q.trim() || browse) && (
        <div className="mt-4 max-h-[55vh] max-w-xl overflow-y-auto rounded border border-neutral-300 bg-white">
          {filtered.filter((c) => !selectedIds.has(c.id)).map((c) => (
            <button
              key={c.id}
              onClick={() => addCondition(c.id, c.name)}
              className="flex min-h-11 w-full items-center justify-between border-b border-neutral-200 px-4 py-2 text-left text-[15px] hover:bg-neutral-100"
            >
              <span className="font-medium text-neutral-800">{c.name}</span>
              <span className="text-sm text-brand-700">+ add</span>
            </button>
          ))}
          {filtered.filter((c) => !selectedIds.has(c.id)).length === 0 && (
            <p className="px-4 py-3 text-sm text-neutral-500">No condition matches “{q.trim()}”.</p>
          )}
        </div>
      )}
      <div className="mt-5">
        <NoteLink flow="authoring" context="condition picker" />
      </div>
    </PageContainer>
  );
}
