// Which Supabase auth events are worth re-resolving the user for.
//
// Why this exists (26 Dec 2026): RequireAuth renders a spinner instead of its
// children while auth is loading (App.tsx), so every re-resolve unmounts the
// page underneath — and the authoring form's state lives in that component. A
// doctor who is already signed in and gets a second SIGNED_IN (another tab
// broadcasting one, a session recovered when the tab becomes visible again,
// the init chain re-notifying) would lose everything typed since the last
// save. A SIGNED_IN for the identity we have already resolved tells us nothing
// new, so it is ignored.

export type AuthEvent = string;

export function isRedundantSignIn(
  event: AuthEvent,
  sessionUserId: string | null,
  knownUserId: string | null
): boolean {
  return (
    event === "SIGNED_IN" &&
    !!sessionUserId &&
    !!knownUserId &&
    sessionUserId === knownUserId
  );
}

// The events that mean "who is signed in may have changed".
export function isIdentityEvent(event: AuthEvent): boolean {
  return event === "SIGNED_IN" || event === "SIGNED_OUT" || event === "USER_UPDATED";
}
