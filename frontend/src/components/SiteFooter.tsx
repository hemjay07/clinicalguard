import { Link } from "react-router-dom";

export const CONTACT_EMAIL = "mujeebopabode07@gmail.com";

// One line under every ordinary page: what the site is, how to reach us, privacy.
export function SiteFooter() {
  return (
    <footer className="mx-auto w-full max-w-6xl px-4 pb-10 pt-2 text-sm text-neutral-500 sm:px-6 lg:mx-0 lg:max-w-[1120px] lg:px-16">
      <div className="border-t border-neutral-300 pt-6">
        <p>ClinicalGuard is a research tool for evaluating AI systems. It is not for patient care.</p>
        <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
          <a href={`mailto:${CONTACT_EMAIL}`} className="hover:text-brand-700">Contact: {CONTACT_EMAIL}</a>
          <Link to="/privacy" className="hover:text-brand-700">Privacy</Link>
        </p>
      </div>
    </footer>
  );
}
