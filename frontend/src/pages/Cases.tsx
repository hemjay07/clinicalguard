import { Link, useSearchParams } from "react-router-dom";
import { api } from "../api/client";
import { useFetch } from "../useFetch";
import { PageContainer, Spinner, ErrorBox, Pager } from "../components/ui";
import { DraftList, DraftsUnavailable, useDrafts } from "../components/DraftList";

// Submitted cases, ten to a page; the page lives in the address (?page=2) so Back returns to it.
const PER_PAGE = 10;

// Cut at the last word boundary before n characters, so a preview never ends mid-word.
function truncate(s: string, n = 160) {
  if (s.length <= n) return s;
  const cut = s.slice(0, n), sp = cut.lastIndexOf(" ");
  return (sp > n * 0.6 ? cut.slice(0, sp) : cut).replace(/[\s,.;:]+$/, "") + "…";
}

export function Cases() {
  const { data, error, loading } = useFetch(() => api.listEvalCases(), []);
  const { drafts, remove, failed, reload } = useDrafts();
  const [params, setParams] = useSearchParams();
  const pages = Math.max(1, Math.ceil((data?.length ?? 0) / PER_PAGE));
  const page = Math.min(pages, Math.max(1, Number(params.get("page")) || 1));
  const shown = data ? data.slice((page - 1) * PER_PAGE, page * PER_PAGE) : [];
  const goPage = (p: number) => {
    setParams((prev) => { const q = new URLSearchParams(prev); if (p > 1) q.set("page", String(p)); else q.delete("page"); return q; });
    document.getElementById("submitted")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <PageContainer>
      <h1 className="cg-page-title">Cases</h1>
      <p className="cg-page-lede">The cases you can see. Tap a case to view it.</p>

      {/* Unfinished work first: this is the page an author goes to looking for
          a case they started, and until now it only ever showed submitted
          ones. */}
      {failed && <div className="mt-6"><DraftsUnavailable onRetry={reload} /></div>}
      {drafts.length > 0 && (
        <div className="mt-6">
          <DraftList drafts={drafts} remove={remove} />
        </div>
      )}
      {drafts.length > 0 && (
        <h2 id="submitted" className="cg-page-kicker mt-10 scroll-mt-20">Submitted</h2>
      )}

      {loading && <div className="mt-6"><Spinner /></div>}
      {error && <div className="mt-6"><ErrorBox message={error} /></div>}

      {data && (
        <ul className="mt-5 space-y-3" id={drafts.length > 0 ? undefined : "submitted"}>
          {shown.map((c) => (
            <li key={c.id}>
              <Link
                to={`/cases/${c.id}`}
                className="cg-card block px-4 py-4 transition-colors hover:border-neutral-400 sm:px-6 sm:py-5"
              >
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                  <span className="font-serif text-lg font-medium text-brand-700">
                    {c.condition_names.length ? c.condition_names.join(", ") : (c.case_id ?? `#${c.id}`)}
                  </span>
                  {c.subtype && <span className="text-xs text-neutral-500">{c.subtype}</span>}
                </div>
                <p className="mt-1.5 text-[15px] leading-relaxed text-neutral-800">{truncate(c.query)}</p>
                <div className="mt-2 flex flex-wrap items-center gap-x-1.5 text-xs text-neutral-500">
                  {c.authored_by && <span>{c.authored_by}</span>}
                  {c.authored_by && c.submitted_at && <span aria-hidden>·</span>}
                  {c.submitted_at && <span>{new Date(c.submitted_at).toLocaleDateString()}</span>}
                </div>
              </Link>
            </li>
          ))}
          {data.length === 0 && (
            <li className="cg-card px-4 py-10 text-center text-sm text-neutral-500">
              {drafts.length > 0
                ? "Nothing submitted yet. Finish one of the cases above."
                : "No cases yet. Cases you author will appear here."}
            </li>
          )}
        </ul>
      )}
      {data && <Pager page={page} pages={pages} onPage={goPage} label="Submitted cases, pages" />}
    </PageContainer>
  );
}
