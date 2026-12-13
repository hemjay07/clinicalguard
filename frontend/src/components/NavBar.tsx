import { useEffect, useState } from "react";
import { NavLink, Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../AuthContext";
import { getAuthorView, setAuthorView, subscribeAuthorView } from "../authorView";
import type { ViewMode } from "../authorView";
import { Mark, drawMarkOnce } from "./Mark";

export const GITHUB_URL = "https://github.com/hemjay07/clinicalguard";

// Nav hierarchy (v1.6, kept in the rebuild): things users DO (Cases, Rating task, Write a case) stay
// visible; reference material lives one click deep; account chrome sits last. The wordmark is the Home
// link. This is the phone and small-tablet bar; from lg up the margin (Rail.tsx) carries the same links.
const DO_LINKS = [{ to: "/cases", label: "Cases" }];

export const REFERENCE_LINKS = [
  { to: "/about", label: "The framework" },
  { to: "/how-it-works", label: "How it works" },
  { to: "/pilot-results", label: "Pilot results" },
  { to: "/example-cases", label: "Example cases" },
  { to: "/conditions", label: "Conditions" },
  { to: "/safety-rules", label: "Safety rules" },
  { to: "/methodology", label: "Methodology" },
];

// The current page carries the margin's sign: a short brand-green bar at the left.
function mobileLinkClass({ isActive }: { isActive: boolean }) {
  return `block px-4 py-3 text-base font-medium transition-colors ${
    isActive ? "text-neutral-900 shadow-[inset_3px_0_0_#1F4D3F]" : "text-neutral-700 hover:text-neutral-900"
  }`;
}

export function NavBar({ everywhere = false }: { everywhere?: boolean }) {
  // Don't advertise "Write a case" while the user is already authoring one.
  const location = useLocation();
  const authoring = location.pathname.startsWith("/author");
  // While a case is being composed, the sheet also carries the Guided / Full form switch (the compose
  // header has no room for it on a phone). On desktop the margin hides the leave-the-case links instead.
  const composing =
    location.pathname.startsWith("/author/compose") || /^\/cases\/[^/]+\/edit$/.test(location.pathname);
  const { user, logout } = useAuth();
  // The rating task is a research task for invited raters. Show its link to the owner and
  // to doctors who said they want to help further; anyone sent the address can still open it.
  const showRating = !!user && (user.is_owner || user.contribute_opt_in);
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<ViewMode>(getAuthorView);
  const [drawMark] = useState(() => drawMarkOnce(location.pathname));

  // Any navigation closes the sheet.
  useEffect(() => { setOpen(false); }, [location.pathname]);
  useEffect(() => subscribeAuthorView(setView), []);

  const switchView = (v: ViewMode) => { setView(v); setAuthorView(v); };

  return (
    // Phones and small tablets; from lg up the margin (Rail) carries the navigation, except on the walkthrough (everywhere).
    <header className={`sticky top-0 z-40 border-b border-neutral-300 bg-neutral-100/95 backdrop-blur${everywhere ? "" : " lg:hidden"}`}>
      <nav className="flex w-full items-center gap-3 px-4 py-2.5 sm:px-6">
        <Link to="/" className="mr-auto inline-flex items-end gap-2 font-serif text-lg font-semibold text-brand-700">
          <Mark size={22} className="mb-[2px] shrink-0" animate={drawMark} />
          ClinicalGuard
        </Link>
        {!authoring && (
          <NavLink to="/author" className="cg-btn-primary px-3.5 py-2 text-sm">Write a case</NavLink>
        )}
        <button
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          aria-label={open ? "Close menu" : "Open menu"}
          className="flex h-11 w-11 items-center justify-center rounded-lg text-neutral-700 transition-colors hover:bg-neutral-200"
        >
          <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" aria-hidden="true">
            {open ? (
              <>
                <line x1="5" y1="5" x2="15" y2="15" />
                <line x1="15" y1="5" x2="5" y2="15" />
              </>
            ) : (
              <>
                <line x1="3" y1="6" x2="17" y2="6" />
                <line x1="3" y1="10" x2="17" y2="10" />
                <line x1="3" y1="14" x2="17" y2="14" />
              </>
            )}
          </svg>
        </button>
      </nav>

      {/* Mobile sheet: doing first, then the reference group, then the account. "Write a case" is in the
          bar itself, so the sheet does not repeat it. */}
      {open && (
        <div className="cg-screen-enter border-t border-neutral-300 bg-neutral-100 px-3 pb-4 pt-2">
          {/* The authoring view switch has no room in the compose header on a
              phone, so it lives here — the one place a phone user already
              looks for the controls this page doesn't show. */}
          {composing && (
            <div className="mb-2 px-1">
              <p className="px-3 pb-1.5 text-xs font-semibold uppercase tracking-wider text-neutral-500">View</p>
              <div className="flex rounded-lg border border-neutral-200 bg-white p-1">
                {([["guided", "Guided"], ["form", "Full form"]] as const).map(([key, label]) => (
                  <button
                    key={key}
                    onClick={() => { switchView(key); setOpen(false); }}
                    className={`flex-1 rounded-md px-3 py-2 text-sm font-medium transition-colors ${
                      view === key ? "bg-brand-700 text-white" : "text-neutral-600 hover:bg-neutral-100"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          )}
          {user && DO_LINKS.map((l) => (
            <NavLink key={l.to} to={l.to} className={mobileLinkClass}>
              {l.label}
            </NavLink>
          ))}
          {showRating && (
            <NavLink to="/decompose" className={mobileLinkClass}>Rating task</NavLink>
          )}

          <p className="mt-2 px-4 pb-1 pt-2 text-xs font-semibold uppercase tracking-wider text-neutral-500">
            Reference
          </p>
          {REFERENCE_LINKS.map((l) => (
            <NavLink key={l.to} to={l.to} className={mobileLinkClass}>
              {l.label}
            </NavLink>
          ))}
          <div className="mt-3 border-t border-neutral-300 px-4 pt-3">
            {user ? (
              <p className="flex items-center justify-between text-[15px] font-medium text-neutral-900">
                <span>{user.display_name}</span>
                <button
                  onClick={() => logout().then(() => navigate("/"))}
                  className="min-h-11 px-1 text-sm font-normal text-neutral-500 hover:text-neutral-900"
                >
                  Log out
                </button>
              </p>
            ) : (
              <NavLink to="/login" className="flex min-h-11 items-center text-[15px] font-medium text-brand-700">Sign in</NavLink>
            )}
            <p className="flex gap-5 text-sm text-neutral-500">
              {user?.is_owner && <NavLink to="/feedback" className="flex min-h-11 items-center hover:text-neutral-900">Feedback</NavLink>}
              <a href={GITHUB_URL} target="_blank" rel="noreferrer" className="flex min-h-11 items-center hover:text-neutral-900">GitHub ↗</a>
            </p>
          </div>
        </div>
      )}
    </header>
  );
}
