import { PageContainer } from "../components/ui";
import { CONTACT_EMAIL } from "../components/SiteFooter";

/* What the app stores and why. Every statement here is a commitment to the
   physicians who sign in; change the app and this page together. */
export function Privacy() {
  return (
    <PageContainer>
      <article className="mx-auto max-w-2xl">
        <h1 className="font-serif text-2xl font-semibold text-neutral-900">Privacy</h1>
        <p className="mt-2 text-slate-600">What ClinicalGuard keeps when you sign in and write a case, and what it is used for.</p>

        <h2 className="mt-8 text-lg font-semibold text-neutral-900">What we keep</h2>
        <ul className="mt-3 list-disc space-y-1.5 pl-5 text-slate-700">
          <li>Your name and email address, from Google or from the sign-in link.</li>
          <li>Your grade (cadre), which you choose once before your first case.</li>
          <li>The cases, rubrics and notes you write, and any ratings you give in a rating task.</li>
        </ul>

        <h2 className="mt-8 text-lg font-semibold text-neutral-900">What it is used for</h2>
        <ul className="mt-3 list-disc space-y-1.5 pl-5 text-slate-700">
          <li>Your email identifies you as the author, so you can edit your own cases. We may write to you about a case you submitted.</li>
          <li>Your grade is reported in research only as a count of contributors at each grade.</li>
          <li>Your cases are used to test AI models. To do that, the text of a case is sent to the providers of the models being tested and of the judge model (at present OpenAI and Anthropic), under terms that do not allow them to train their models on it.</li>
          <li>If your case is accepted into the study, you are named in the acknowledgements of the research paper. Tell us if you would prefer not to be named.</li>
        </ul>

        <h2 className="mt-8 text-lg font-semibold text-neutral-900">Your case</h2>
        <ul className="mt-3 list-disc space-y-1.5 pl-5 text-slate-700">
          <li>You remain the author of what you write.</li>
          <li>By submitting a case you allow ClinicalGuard to use it to evaluate AI models and in research. We publish a case only with its author's agreement.</li>
          <li>A case is accepted into the study when every section is filled in with at least one required item, it is a realistic clinical question with no identifiable patient, and it is not a test entry or a duplicate. Acceptance is a check for completeness. It is not a grade of your clinical judgement.</li>
          <li>You can ask us to stop using a case. Results already produced with it stay as they are.</li>
        </ul>

        <h2 className="mt-8 text-lg font-semibold text-neutral-900">Who can see it</h2>
        <ul className="mt-3 list-disc space-y-1.5 pl-5 text-slate-700">
          <li>When signed in, you see only your own cases. The project's maintainers can see all cases and who wrote them.</li>
          <li>Your name and email are not shown on the public site.</li>
          <li>Most cases are kept private as a test set, so that AI models cannot be trained on them. A small number may be published as examples, only with the author's agreement.</li>
          <li>The site uses no advertising or analytics trackers. Sign-in is handled by Supabase.</li>
        </ul>

        <h2 className="mt-8 text-lg font-semibold text-neutral-900">Patients</h2>
        <p className="mt-3 text-slate-700">
          Do not enter anything that could identify a real patient. Base a case on the kind of
          patient you see, with the details changed.
        </p>

        <h2 className="mt-8 text-lg font-semibold text-neutral-900">Changing or removing your data</h2>
        <p className="mt-3 text-slate-700">
          You can edit your cases at any time from your Cases page. To withdraw a case or delete
          your account, write to <a href={`mailto:${CONTACT_EMAIL}`} className="font-medium text-brand-700 hover:underline">{CONTACT_EMAIL}</a>.
        </p>

        <p className="mt-8 text-sm text-slate-500">Last updated 1 December 2026.</p>
      </article>
    </PageContainer>
  );
}
