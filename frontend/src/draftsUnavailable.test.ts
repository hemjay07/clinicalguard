// An unread drafts list must not look like an empty one. Drives the real page
// through testHarness.ts (no DOM in this suite).

import { describe, it, expect, vi, afterEach } from "vitest";

const env = vi.hoisted(() => {
  (globalThis as any).localStorage = { length: 0, key: () => null, getItem: () => "1", setItem: () => {}, removeItem: () => {} };
  return { api: {} as any };
});

vi.mock("react", async () => {
  const actual = await vi.importActual<any>("react");
  const { hooks } = await import("./testHarness");
  return { ...actual, default: { ...actual, ...hooks }, ...hooks };
});
vi.mock("react-router-dom", () => ({ Link: () => null, useNavigate: () => () => {} }));
vi.mock("./api/client", () => ({ api: env.api, ApiError: class extends Error {} }));
vi.mock("./useFetch", () => ({ useFetch: () => ({ data: null, error: null, loading: false }) }));
vi.mock("./AuthContext", () => ({ useAuth: () => ({ user: { id: 1 } }) }));

const { mount, unmount, settle, propsWith } = await import("./testHarness");
const { ConditionPicker } = await import("./pages/ConditionPicker");

const wait = async () => {
  await new Promise((r) => setTimeout(r, 0));
  settle();
};

afterEach(unmount);

describe("the unfinished list", () => {
  it("says it could not be loaded, and Try again brings the case back", async () => {
    env.api.listDrafts = async () => { throw new Error("offline"); };
    mount(ConditionPicker);
    await wait();
    expect(propsWith("onRetry")).not.toBeNull();

    env.api.listDrafts = async () => [{ id: "d1", condition_ids: [], form_state: {}, updated_at: "2026-12-26T09:00:00Z" }];
    propsWith("onRetry").onRetry();
    await wait();
    expect(propsWith("onRetry")).toBeNull();
    expect(propsWith("drafts").drafts).toHaveLength(1);
  });
});
