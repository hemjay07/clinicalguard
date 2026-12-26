import { describe, it, expect } from "vitest";
import { isIdentityEvent, isRedundantSignIn } from "./authEvents";

// Regression (26 Dec 2026): a second SIGNED_IN for an identity already
// resolved put RequireAuth back into its loading spinner, which unmounts the
// authoring form and loses everything typed since the last save.
describe("isRedundantSignIn", () => {
  it("ignores a repeat SIGNED_IN for the user already resolved", () => {
    expect(isRedundantSignIn("SIGNED_IN", "user-1", "user-1")).toBe(true);
  });

  it("does not ignore a SIGNED_IN for a different user", () => {
    expect(isRedundantSignIn("SIGNED_IN", "user-2", "user-1")).toBe(false);
  });

  it("does not ignore the first SIGNED_IN, when no user is known yet", () => {
    expect(isRedundantSignIn("SIGNED_IN", "user-1", null)).toBe(false);
  });

  it("never ignores a sign-out or a user update", () => {
    expect(isRedundantSignIn("SIGNED_OUT", null, "user-1")).toBe(false);
    expect(isRedundantSignIn("USER_UPDATED", "user-1", "user-1")).toBe(false);
  });
});

describe("isIdentityEvent", () => {
  it("covers exactly the events that change who is signed in", () => {
    expect(isIdentityEvent("SIGNED_IN")).toBe(true);
    expect(isIdentityEvent("SIGNED_OUT")).toBe(true);
    expect(isIdentityEvent("USER_UPDATED")).toBe(true);
    expect(isIdentityEvent("TOKEN_REFRESHED")).toBe(false);
    expect(isIdentityEvent("INITIAL_SESSION")).toBe(false);
  });
});
