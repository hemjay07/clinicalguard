import { useEffect, useState } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../AuthContext";
import { Mark, drawMarkOnce } from "./Mark";
import { usePageIndexState } from "./pageIndex";
import type { IndexItem } from "./pageIndex";
import { GITHUB_URL, REFERENCE_LINKS } from "./NavBar";

// The desktop margin, one tree (13 Dec 2026): the mark, then "Write a case", then where a user can go
// (Cases when signed in, Rating task for the owner and opted-in doctors, Reference), then the account,
// small, at the foot. A page's own sections sit under that page's name in Reference, or under "On this
// page" for pages outside it; reference stays one click deep elsewhere (#27). While a case is being
// written the margin carries only the case outline: everything else invites leaving a half-written case.
const linkClass = ({ isActive }: { isActive: boolean }) => `cg-rail-link${isActive ? " is-on" : ""}`;

// One entry of a page's own list: a section, or a step of the case outline (numbered phases, steps with
// an answered dot).
function Entry({ it, n, on }: { it: IndexItem; n: number | null; on: boolean }) {
  const lead = it.level ? <i className={`cg-rail-dot${it.filled ? " is-filled" : ""}`} aria-hidden="true" />
    : n !== null ? <span>{String(n).padStart(2, "0")}</span> : null;
  const cls = `${it.level ? "is-sub" : n === null ? "is-plain" : ""}${on ? " is-on" : ""}`;
  const label = <>{lead}{it.label}{it.level && it.filled ? <span className="sr-only"> (answered)</span> : null}</>;
  return (
    <li>
      {it.onSelect
        ? <button type="button" onClick={it.onSelect} className={cls} aria-current={on ? "step" : undefined}>{label}</button>
        : <a href={`#${it.id}`} className={cls} aria-current={on ? "location" : undefined}>{label}</a>}
    </li>
  );
}

function Sections({ items, current, numbered }: { items: IndexItem[]; current: string | null; numbered: boolean }) {
  const heads = items.filter((x) => !x.level);
  return (
    <ol className="cg-rail-index">
      {items.map((it) => <Entry key={it.id} it={it} n={numbered && !it.level ? heads.indexOf(it) + 1 : null} on={current === it.id || !!it.current} />)}
    </ol>
  );
}

// Which section is in view, unless the page says which part is current (the writing steps).
function useCurrentSection(items: IndexItem[], active: string | null) {
  const [spy, setSpy] = useState<string | null>(null);
  useEffect(() => {
    if (active || !items.length) return;
    const io = new IntersectionObserver(
      (entries) => entries.forEach((e) => { if (e.isIntersecting) setSpy(e.target.id); }),
      { rootMargin: "-40% 0px -55% 0px" },
    );
    items.forEach((it) => { const el = document.getElementById(it.id); if (el) io.observe(el); });
    return () => io.disconnect();
  }, [items, active]);
  return active ?? spy;
}

function Account({ composing }: { composing: boolean }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const github = !composing && <a href={GITHUB_URL} target="_blank" rel="noreferrer">GitHub ↗</a>;
  if (!user) return <div className="cg-rail-foot"><NavLink to="/login" className={linkClass}>Sign in</NavLink><p className="cg-rail-small">{github}</p></div>;
  return (
    <div className="cg-rail-foot">
      <p className="cg-rail-acct"><span>{user.display_name}</span><button type="button" onClick={() => logout().then(() => navigate("/"))}>Log out</button></p>
      <p className="cg-rail-small">{user.is_owner && <NavLink to="/feedback">Feedback</NavLink>}{github}</p>
    </div>
  );
}

export function Rail() {
  const location = useLocation();
  const { user } = useAuth();
  const { items, active } = usePageIndexState();
  const authoring = location.pathname.startsWith("/author");
  const composing = location.pathname.startsWith("/author/compose") || /^\/cases\/[^/]+\/edit$/.test(location.pathname);
  const showRating = !!user && (user.is_owner || user.contribute_opt_in);
  const here = REFERENCE_LINKS.find((l) => location.pathname.startsWith(l.to));
  const [refOpen, setRefOpen] = useState(!!here);
  const [drawMark] = useState(() => drawMarkOnce(location.pathname));
  const current = useCurrentSection(items, active);
  useEffect(() => { setRefOpen(!!here); }, [here]);
  const sections = items.length > 0 ? <Sections items={items} current={current} numbered={composing} /> : null;

  return (
    <aside className="cg-rail" aria-label="Site">
      <Link to="/" className="cg-rail-brand"><Mark size={26} className="shrink-0" animate={drawMark} />ClinicalGuard</Link>
      {!authoring && <NavLink to="/author" className="cg-btn-primary w-full py-2.5">Write a case</NavLink>}
      {/* Scrolls inside the margin on short screens; the account foot stays pinned. */}
      <div className="cg-rail-scroll">
        {composing ? sections && <nav aria-label="Case outline">{sections}</nav> : (
          <nav aria-label="Site links" className="cg-rail-links">
            {user && <NavLink to="/cases" className={linkClass}>Cases</NavLink>}
            {showRating && <NavLink to="/decompose" className={linkClass}>Rating task</NavLink>}
            <button type="button" className={`cg-rail-group${here ? " is-here" : ""}`} aria-expanded={refOpen} onClick={() => setRefOpen((v) => !v)}>
              Reference <span aria-hidden="true">{refOpen ? "−" : "+"}</span>
            </button>
            {refOpen && (
              <div className="cg-rail-sub">
                {REFERENCE_LINKS.map((l) => (
                  <div key={l.to}>
                    <NavLink to={l.to} className={linkClass}>{l.label}</NavLink>
                    {here === l && sections && <div className="cg-rail-nest">{sections}</div>}
                  </div>
                ))}
              </div>
            )}
          </nav>
        )}
        {!composing && !here && sections && (
          <nav aria-label="On this page" className="cg-rail-onpage"><p className="cg-rail-label">On this page</p>{sections}</nav>
        )}
      </div>
      <Account composing={composing} />
    </aside>
  );
}
