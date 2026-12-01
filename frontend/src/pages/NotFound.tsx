import { Link } from "react-router-dom";
import { PageContainer } from "../components/ui";

export function NotFound() {
  return (
    <PageContainer>
      <div className="mx-auto max-w-xl py-10">
        <h1 className="font-serif text-2xl font-semibold text-neutral-900">Page not found</h1>
        <p className="mt-2 text-slate-600">There is no page at this address. It may have moved.</p>
        <ul className="mt-5 space-y-2 text-brand-700">
          <li><Link to="/" className="font-medium hover:underline">Home</Link></li>
          <li><Link to="/how-it-works" className="font-medium hover:underline">How one case is scored</Link></li>
          <li><Link to="/about" className="font-medium hover:underline">The framework</Link></li>
        </ul>
      </div>
    </PageContainer>
  );
}
