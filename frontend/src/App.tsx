import { lazy, Suspense, useEffect } from "react";
import { Routes, Route, Navigate, useLocation } from "react-router-dom";
import { warmUpApi } from "./api/client";
import { AuthProvider, useAuth } from "./AuthContext";
import { NavBar } from "./components/NavBar";
import { Rail } from "./components/Rail";
import { PageIndexProvider } from "./components/pageIndex";
import { Home } from "./pages/Home";
import { Login } from "./pages/Login";
import { NotFound } from "./pages/NotFound";
import { Spinner, PageContainer, ServerDown } from "./components/ui";
import { SiteFooter } from "./components/SiteFooter";

// Every page but the landing, sign-in and not-found loads on its first visit,
// so an invited doctor's phone downloads only the landing (budget 300 KB).
const Conditions = lazy(() => import("./pages/Conditions").then((m) => ({ default: m.Conditions })));
const ConditionDetail = lazy(() => import("./pages/ConditionDetail").then((m) => ({ default: m.ConditionDetail })));
const SafetyRules = lazy(() => import("./pages/SafetyRules").then((m) => ({ default: m.SafetyRules })));
const ConditionPicker = lazy(() => import("./pages/ConditionPicker").then((m) => ({ default: m.ConditionPicker })));
const Authoring = lazy(() => import("./pages/Authoring").then((m) => ({ default: m.Authoring })));
const Cases = lazy(() => import("./pages/Cases").then((m) => ({ default: m.Cases })));
const CaseDetail = lazy(() => import("./pages/CaseDetail").then((m) => ({ default: m.CaseDetail })));
const Feedback = lazy(() => import("./pages/Feedback").then((m) => ({ default: m.Feedback })));
const Methodology = lazy(() => import("./pages/Methodology").then((m) => ({ default: m.Methodology })));
const About = lazy(() => import("./pages/About").then((m) => ({ default: m.About })));
const HowItWorks = lazy(() => import("./pages/HowItWorks").then((m) => ({ default: m.HowItWorks })));
const PilotResults = lazy(() => import("./pages/PilotResults").then((m) => ({ default: m.PilotResults })));
const ExampleCases = lazy(() => import("./pages/ExampleCases").then((m) => ({ default: m.ExampleCases })));
const Privacy = lazy(() => import("./pages/Privacy").then((m) => ({ default: m.Privacy })));

// Auth-gated (ADR-031): authoring, case browsing (result privacy — an author
// sees only their own cases). Reference material (conditions, safety rules,
// methodology) stays open.
function RequireAuth({ children }: { children: React.ReactNode }) {
  const { user, loading, serverDown, retry } = useAuth();
  const location = useLocation();
  if (loading) return <PageContainer><Spinner /></PageContainer>;
  // Signed in, but the server did not answer: say so, rather than sending a signed-in doctor back to the form.
  if (serverDown) return <PageContainer><ServerDown onRetry={retry} /></PageContainer>;
  if (!user) return <Navigate to="/login" state={{ from: location.pathname + location.search }} replace />;
  return <>{children}</>;
}

// Browser tab titles. Longest matching prefix wins; unknown addresses get the site name.
const TITLES: [string, string][] = [
  ["/how-it-works", "How one case is scored"], ["/pilot-results", "Pilot results"], ["/methodology", "Methodology"],
  ["/about", "The framework"], ["/conditions", "Conditions"], ["/safety-rules", "Safety rules"], ["/privacy", "Privacy"], ["/example-cases", "Example cases"],
  ["/login", "Sign in"], ["/author", "Write a case"], ["/cases", "Cases"], ["/feedback", "Feedback"],
];
// Full-height tools keep the screen to themselves.
const NO_FOOTER = ["/how-it-works", "/author/compose"];

function AppRoutes() {
  const { pathname } = useLocation();
  useEffect(() => {
    const hit = TITLES.find(([p]) => pathname === p || pathname.startsWith(p + "/"));
    document.title = hit ? `${hit[1]} · ClinicalGuard` : "ClinicalGuard";
  }, [pathname]);
  // A new page starts at the top. Links to a section (/methodology#open) are left to that page.
  useEffect(() => { if (!window.location.hash) window.scrollTo(0, 0); }, [pathname]);
  const footer = !NO_FOOTER.some((p) => pathname.startsWith(p)) && !/^\/cases\/[^/]+\/edit/.test(pathname);
  // The walkthrough is a full-screen presentation built for the full width under a slim top bar; the desktop
  // margin would take 212 px from its three-column scenes. It keeps the top bar at every width instead.
  const immersive = pathname.startsWith("/how-it-works");
  // Start waking the free-tier backend the moment any page loads, so it's
  // usually warm by the time the user reaches a data page.
  useEffect(() => { warmUpApi(); }, []);
  return (
    <PageIndexProvider>
    <div className="min-h-screen">
      {!immersive && <Rail />}
      <NavBar everywhere={immersive} />
      <div className={immersive ? "" : "lg:pl-[var(--cg-rail)]"}>
      <main>
        <Suspense fallback={<PageContainer><Spinner /></PageContainer>}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/login" element={<Login />} />
          <Route path="/author" element={<RequireAuth><ConditionPicker /></RequireAuth>} />
          <Route path="/author/compose" element={<RequireAuth><Authoring /></RequireAuth>} />
          <Route path="/conditions" element={<Conditions />} />
          <Route path="/conditions/:conditionId" element={<ConditionDetail />} />
          <Route path="/safety-rules" element={<SafetyRules />} />
          <Route path="/cases" element={<RequireAuth><Cases /></RequireAuth>} />
          <Route path="/cases/:caseId" element={<RequireAuth><CaseDetail /></RequireAuth>} />
          <Route path="/cases/:caseId/edit" element={<RequireAuth><Authoring /></RequireAuth>} />
          {/* The rating task is closed until the ethics answer (RATING_OPEN in the server's
              routers/decomposition.py). Its page is kept in pages/Decompose.tsx. */}
          <Route path="/decompose" element={<Navigate to="/" replace />} />
          <Route path="/feedback" element={<RequireAuth><Feedback /></RequireAuth>} />
          <Route path="/eval-dashboard" element={<Navigate to="/pilot-results" replace />} />
          <Route path="/privacy" element={<Privacy />} />
          <Route path="/example-cases" element={<ExampleCases />} />
          <Route path="/methodology" element={<Methodology />} />
          <Route path="/about" element={<About />} />
          <Route path="/how-it-works" element={<HowItWorks />} />
          <Route path="/pilot-results" element={<PilotResults />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
        </Suspense>
      </main>
      {footer && <SiteFooter />}
      </div>
    </div>
    </PageIndexProvider>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AppRoutes />
    </AuthProvider>
  );
}
