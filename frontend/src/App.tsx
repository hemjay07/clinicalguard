import { useEffect } from "react";
import { Routes, Route, Navigate, useLocation } from "react-router-dom";
import { warmUpApi } from "./api/client";
import { AuthProvider, useAuth } from "./AuthContext";
import { NavBar } from "./components/NavBar";
import { Home } from "./pages/Home";
import { Conditions } from "./pages/Conditions";
import { ConditionDetail } from "./pages/ConditionDetail";
import { SafetyRules } from "./pages/SafetyRules";
import { ConditionPicker } from "./pages/ConditionPicker";
import { Authoring } from "./pages/Authoring";
import { Login } from "./pages/Login";
import { Cases } from "./pages/Cases";
import { CaseDetail } from "./pages/CaseDetail";
import { Decompose } from "./pages/Decompose";
import { Feedback } from "./pages/Feedback";
import { Methodology } from "./pages/Methodology";
import { About } from "./pages/About";
import { Spinner, PageContainer } from "./components/ui";
import { HowItWorks } from "./pages/HowItWorks";
import { PilotResults } from "./pages/PilotResults";
import { NotFound } from "./pages/NotFound";
import { ExampleCases } from "./pages/ExampleCases";
import { Privacy } from "./pages/Privacy";
import { SiteFooter } from "./components/SiteFooter";

// Auth-gated (ADR-031): authoring, case browsing (result privacy — an author
// sees only their own cases), and the decomposition task. Reference material
// (conditions, safety rules, methodology) stays open.
function RequireAuth({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <PageContainer><Spinner /></PageContainer>;
  if (!user) return <Navigate to="/login" state={{ from: location.pathname + location.search }} replace />;
  return <>{children}</>;
}

// Browser tab titles. Longest matching prefix wins; unknown addresses get the site name.
const TITLES: [string, string][] = [
  ["/how-it-works", "How one case is scored"], ["/pilot-results", "Pilot results"], ["/methodology", "Methodology"],
  ["/about", "The framework"], ["/conditions", "Conditions"], ["/safety-rules", "Safety rules"], ["/privacy", "Privacy"], ["/example-cases", "Example cases"],
  ["/login", "Sign in"], ["/author", "Author a case"], ["/cases", "Cases"], ["/decompose", "Rating task"], ["/feedback", "Feedback"],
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
  // Start waking the free-tier backend the moment any page loads, so it's
  // usually warm by the time the user reaches a data page.
  useEffect(() => { warmUpApi(); }, []);
  return (
    <div className="min-h-screen">
      <NavBar />
      <main>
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
          <Route path="/decompose" element={<RequireAuth><Decompose /></RequireAuth>} />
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
      </main>
      {footer && <SiteFooter />}
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AppRoutes />
    </AuthProvider>
  );
}
