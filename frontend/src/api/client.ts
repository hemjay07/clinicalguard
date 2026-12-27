// Typed fetch wrapper around the ClinicalGuard API.

import { isAuthRetryableFetchError } from "@supabase/supabase-js";
import { supabase } from "../supabase";
import type {
  ConditionListItem,
  ConditionDetails,
  SafetyRule,
  SourceMaterial,
  EvalCaseListItem,
  EvalCaseDetail,
  EvalCasePayload,
  CreatedCase,
  CaseDraftDto,
  AuthUser,
  DecompositionItemsPayload,
  DecompositionResponse,
  DecompositionDecision,
  FeedbackFlow,
  FeedbackItem,
} from "../types";

const BASE = import.meta.env.VITE_API_URL ?? "http://localhost:8011";

export class ApiError extends Error {
  status: number;
  detail: unknown;
  constructor(status: number, detail: unknown, message: string) {
    super(message);
    this.status = status;
    this.detail = detail;
  }
}

// A sign-in past its hour that could not be renewed (no answer from the sign-in
// service): the library reports no session and keeps the sign-in. The request
// goes out without it, so pages open to everyone still load; a refusal that
// comes back is then a lost connection, not a doctor who is signed out.
async function signIn(): Promise<{ header: Record<string, string>; unrenewed: boolean }> {
  // supabase-js holds the session locally and refreshes it as needed; the
  // verified access token is the only identity the backend accepts (ADR-031).
  const { data, error } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  return { header: token ? { Authorization: `Bearer ${token}` } : {}, unrenewed: !token && isAuthRetryableFetchError(error) };
}

const authHeader = async (): Promise<Record<string, string>> => (await signIn()).header;

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const { header, unrenewed } = await signIn();
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: {
      // Only with a body: on a plain read it costs a permission round trip first.
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...header,
      ...init?.headers,
    },
  });
  if (res.status === 401 && unrenewed) throw new Error("Check your connection and try again.");
  if (!res.ok) {
    let detail: unknown = null;
    try {
      detail = (await res.json()).detail;
    } catch {
      /* non-JSON error body */
    }
    const message =
      typeof detail === "string" ? detail : `Request failed (${res.status})`;
    throw new ApiError(res.status, detail, message);
  }
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

// For what a doctor sends: a request that never answers would lock the form or
// hold back every later save. 90 s is longer than the server takes to wake. The
// clock covers the sign-in check too, and what is given up on is not sent later.
function limited<T>(path: string, init: RequestInit): Promise<T> {
  const stop = new AbortController();
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      stop.abort();
      reject(new Error("Submission failed.")); // the form's own words when it knows no more
    }, 90_000);
    request<T>(path, { ...init, signal: stop.signal }).then(resolve, reject).finally(() => clearTimeout(timer));
  });
}

// Cache for endpoints whose data is static per backend deployment (guideline
// data: conditions, subtypes, source material, safety rules). localStorage +
// stale-while-revalidate: anything cached in the last week renders instantly
// — including across a Render cold start — while a background refresh keeps
// the copy current for the next visit.
// Raise the number whenever a page is taken down or held back, so a browser asks
// again instead of showing the copy it kept (v3: the twelve doubtful doses).
const CACHE_PREFIX = "cg_api_v3:";
const FRESH_TTL_MS = 30 * 60 * 1000;
const STALE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function cacheStore(path: string, data: unknown): void {
  try {
    localStorage.setItem(CACHE_PREFIX + path, JSON.stringify({ at: Date.now(), data }));
  } catch {
    /* quota exceeded — serve uncached */
  }
}

// A copy without the mark was saved before the server could hold back a treatment
// with a doubtful dose, so it may still contain one. Ask again instead of showing it.
// The mark is the newest one, so a copy older than any of them is refused too.
const saysIfTakenDown = (d: { dose_may_be_misprinted?: boolean }) => d.dose_may_be_misprinted !== undefined;

async function cachedRequest<T>(path: string, usable: (data: T) => boolean = () => true): Promise<T> {
  let entry: { at: number; data: T } | null = null;
  try {
    const raw = localStorage.getItem(CACHE_PREFIX + path);
    if (raw) entry = JSON.parse(raw);
    if (entry && !usable(entry.data)) entry = null;
  } catch {
    /* corrupt cache entry — fall through to network */
  }
  const age = entry ? Date.now() - entry.at : Infinity;
  if (entry && age < FRESH_TTL_MS) return entry.data;
  if (entry && age < STALE_TTL_MS) {
    // Serve stale instantly; refresh behind for next time. The refresh also
    // wakes the free-tier backend, so nothing downstream pays the cold start.
    request<T>(path).then((data) => cacheStore(path, data)).catch(() => {});
    return entry.data;
  }
  const data = await request<T>(path);
  cacheStore(path, data);
  return data;
}

// Fire-and-forget wake-up call. The Render free tier spins the backend down
// when idle; pinging from the app shell on first load means it starts booting
// while the user is still reading the landing page. Once it's up, prefetch
// the conditions list (open endpoint) so the authoring entry point renders
// instantly even for a first-time visitor.
export function warmUpApi(): void {
  fetch(`${BASE}/health`)
    .then(() => api.listConditions())
    .catch(() => {
      /* backend waking up or offline — data fetches surface real errors */
    });
}

export const api = {
  baseUrl: BASE,
  health: () => request<{ status: string }>("/health"),
  listConditions: () => cachedRequest<ConditionListItem[]>("/api/v1/conditions"),
  subtypes: (id: number) =>
    cachedRequest<string[]>(`/api/v1/conditions/${id}/subtypes`),
  conditionDetails: (id: number) =>
    cachedRequest<ConditionDetails>(`/api/v1/conditions/${id}/details`, saysIfTakenDown),
  sourceMaterial: (id: number, subtype: string | null) => {
    const qs = subtype ? `?subtype=${encodeURIComponent(subtype)}` : "";
    return cachedRequest<SourceMaterial>(`/api/v1/conditions/${id}/source-material${qs}`, saysIfTakenDown);
  },
  safetyRules: () => cachedRequest<SafetyRule[]>("/api/v1/safety-rules"),
  listEvalCases: () => request<EvalCaseListItem[]>("/api/v1/eval-cases"),
  evalCaseCount: () => request<{ count: number }>("/api/v1/eval-cases/count"),
  evalCase: (id: number) =>
    request<EvalCaseDetail>(`/api/v1/eval-cases/${id}`),
  createEvalCase: (payload: EvalCasePayload) =>
    limited<CreatedCase>("/api/v1/eval-cases", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateEvalCase: (id: number, payload: EvalCasePayload) =>
    limited<CreatedCase>(`/api/v1/eval-cases/${id}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),
  listDrafts: () => request<CaseDraftDto[]>("/api/v1/drafts"),
  // base_updated_at: the version this text was typed over. The server answers 409
  // with its own copy instead of overwriting a version we have not seen.
  saveDraft: (id: string, body: { condition_ids: unknown; form_state: unknown; screen_id: string | null; base_updated_at?: string | null }) =>
    limited<CaseDraftDto>(`/api/v1/drafts/${id}`, { method: "PUT", body: JSON.stringify(body) }),
  // base: the version being discarded. The server keeps one saved since.
  deleteDraft: (id: string, base?: string | null) =>
    request<void>(`/api/v1/drafts/${id}${base ? `?base_updated_at=${encodeURIComponent(base)}` : ""}`, { method: "DELETE" }),
  me: () => request<AuthUser>("/api/v1/auth/me"),
  setCadre: (cadre: string, cadreOther: string | null) =>
    request<AuthUser>("/api/v1/auth/me/cadre", {
      method: "PUT",
      body: JSON.stringify({ cadre, cadre_other: cadreOther }),
    }),
  contributeInterest: () =>
    request<AuthUser>("/api/v1/auth/me/contribute-interest", { method: "POST" }),
  downloadAuthorsCsv: async () => {
    const res = await fetch(`${BASE}/api/v1/auth/authors/export`, {
      headers: await authHeader(),
    });
    if (!res.ok) throw new ApiError(res.status, null, `Export failed (${res.status})`);
    const blobUrl = URL.createObjectURL(await res.blob());
    const a = document.createElement("a");
    a.href = blobUrl;
    a.download = "authors.csv";
    a.click();
    URL.revokeObjectURL(blobUrl);
  },
  decompositionItems: () =>
    request<DecompositionItemsPayload>("/api/v1/decomposition/items"),
  myDecompositionResponses: () =>
    request<DecompositionResponse[]>("/api/v1/decomposition/responses"),
  saveDecompositionResponse: (
    itemId: number,
    payload: {
      decision: DecompositionDecision;
      split_count: number | null;
      split_labels: string[] | null;
      reason: string;
    },
  ) =>
    request<DecompositionResponse>(`/api/v1/decomposition/responses/${itemId}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),
  // Friction capture (owner-readable only; submitting is open to any
  // signed-in user). The 204 response is deliberate — nothing to react to.
  submitFeedback: (flow: FeedbackFlow, context: string | null, note: string) =>
    request<void>("/api/v1/feedback", {
      method: "POST",
      body: JSON.stringify({ flow, context, note }),
    }),
  listFeedback: () => request<FeedbackItem[]>("/api/v1/feedback"),
  downloadFeedbackCsv: async () => {
    const res = await fetch(`${BASE}/api/v1/feedback/export`, {
      headers: await authHeader(),
    });
    if (!res.ok) throw new ApiError(res.status, null, `Export failed (${res.status})`);
    const blobUrl = URL.createObjectURL(await res.blob());
    const a = document.createElement("a");
    a.href = blobUrl;
    a.download = "feedback.csv";
    a.click();
    URL.revokeObjectURL(blobUrl);
  },
  // Owner-only CSV export; fetched with the auth header and saved as a blob
  // (a plain <a href> couldn't carry the Authorization header).
  downloadDecompositionCsv: async () => {
    const res = await fetch(`${BASE}/api/v1/decomposition/export?format=csv`, {
      headers: await authHeader(),
    });
    if (!res.ok) throw new ApiError(res.status, null, `Export failed (${res.status})`);
    const blobUrl = URL.createObjectURL(await res.blob());
    const a = document.createElement("a");
    a.href = blobUrl;
    a.download = "decomposition_responses.csv";
    a.click();
    URL.revokeObjectURL(blobUrl);
  },
};
