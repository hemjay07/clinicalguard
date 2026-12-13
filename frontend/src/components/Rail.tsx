import { useEffect, useState } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../AuthContext";
import { Mark, drawMarkOnce } from "./Mark";
import { usePageIndexState } from "./pageIndex";
import type { IndexItem } from "./pageIndex";
import { GITHUB_URL, REFERENCE_LINKS } from "./NavBar";

// The desktop margin (direction A). Same hierarchy as the v1.6 top bar it replaces: things a user DOES
// stay visible (Cases when signed in, Rating task for the owner and opted-in doctors, Write a case);
// reference lives one click deep under Reference. While a case is being composed the margin carries only
// the mark, the case outline and the account: everything else invites leaving a half-written case.
const linkClass = ({ isActive }: { isActive: boolean }) => `cg-rail-link${isActive ? " is-on" : ""}`;

function IndexEntry({ it, n, on }: { it: IndexItem; n: number; on: boolean }) {
  const lead = it.level ? <i className={`cg-rail-dot${it.filled ? " is-filled" : ""}`} aria-hidden="true" /> : <span>{String(n).padStart(2, "0")}</span>;
  const cls = `${it.level ? "is-sub" : ""}${on ? " is-on" : ""}`;
  const label = <>{lead}{it.label}{it.level && it.filled ? <span className="sr-only"> (answered)</span> : null}</>;
  return (
    <li>
      {it.onSelect
        ? <button type="button" onClick={it.onSelect} className={cls} aria-current={on ? "step" : undefined}>{label}</button>
        : <a href={`#${it.id}`} className={cls} aria-current={on ? "location" : undefined}>{label}</a>}
    </li>
  );
}

export function Rail() {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const { items, active } = usePageIndexState();
  const authoring = location.pathname.startsWith("/author");
  const composing = location.pathname.startsWith("/author/compose") || /^\/cases\/[^/]+\/edit$/.test(location.pathname);
  const showRating = !!user && (user.is_owner || user.contribute_opt_in);
  const onReference = REFERENCE_LINKS.some((l) => location.pathname.startsWith(l.to));
  const [refOpen, setRefOpen] = useState(onReference);
  const [spy, setSpy] = useState<string | null>(null);
  const [drawMark] = useState(() => drawMarkOnce(location.pathname));

  useEffect(() => { setRefOpen(onReference); }, [onReference]);
  useEffect(() => {
    if (active || !items.length) return;
    const io = new IntersectionObserver(
      (entries) => entries.forEach((e) => { if (e.isIntersecting) setSpy(e.target.id); }),
      { rootMargin: "-40% 0px -55% 0px" },
    );
    items.forEach((it) => { const el = document.getElementById(it.id); if (el) io.observe(el); });
    return () => io.disconnect();
  }, [items, active]);
  const current = active ?? spy;

  return (
    <aside className="cg-rail" aria-label="Site">
      <Link to="/" className="cg-rail-brand"><Mark size={26} className="shrink-0" animate={drawMark} />ClinicalGuard</Link>
      {/* The page's sections and the site links scroll inside the margin; the foot stays pinned, so
          "Write a case" and the account links are always on screen, even on short laptop screens. */}
      <div className="cg-rail-scroll">
        {items.length > 0 && (
          <nav aria-label="On this page">
            <ol className="cg-rail-index">
              {items.map((it) => <IndexEntry key={it.id} it={it} n={items.filter((x) => !x.level).indexOf(it) + 1} on={current === it.id || !!it.current} />)}
            </ol>
          </nav>
        )}
        {!composing && (
          <nav aria-label="Site links" className="cg-rail-links">
            {user && <NavLink to="/cases" className={linkClass}>Cases</NavLink>}
            {showRating && <NavLink to="/decompose" className={linkClass}>Rating task</NavLink>}
            <button type="button" className={`cg-rail-link${onReference ? " is-on" : ""}`} aria-expanded={refOpen} onClick={() => setRefOpen((v) => !v)}>
              Reference <span aria-hidden="true">{refOpen ? "−" : "+"}</span>
            </button>
            {refOpen && (
              <div className="cg-rail-sub">
                {REFERENCE_LINKS.map((l) => <NavLink key={l.to} to={l.to} className={linkClass}>{l.label}</NavLink>)}
              </div>
            )}
          </nav>
        )}
      </div>
      <div className="cg-rail-foot">
        {!authoring && <NavLink to="/author" className="cg-btn-primary w-full py-2.5">Write a case</NavLink>}
        {user ? (
          <div className="cg-rail-account">
            <span className="cg-rail-name">{user.display_name}</span>
            {user.is_owner && <NavLink to="/feedback" className={linkClass}>Feedback</NavLink>}
            <button type="button" className="cg-rail-link" onClick={() => logout().then(() => navigate("/"))}>Log out</button>
          </div>
        ) : (
          <NavLink to="/login" className={linkClass}>Sign in</NavLink>
        )}
        {!composing && <a href={GITHUB_URL} target="_blank" rel="noreferrer" className="cg-rail-link">GitHub ↗</a>}
      </div>
    </aside>
  );
}
