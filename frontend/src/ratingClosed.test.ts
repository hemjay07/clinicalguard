// The rating task is closed until the ethics answer: no way in, and its page kept.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { StaticRouter } from "react-router-dom/server";
import { describe, expect, it, vi } from "vitest";

// The owner, who used to see the link.
const owner = { id: 1, display_name: "Dr Test", is_owner: true, contribute_opt_in: true, cadre: "Registrar" };
vi.mock("./AuthContext", () => ({
  AuthProvider: ({ children }: { children: ReactElement }) => children,
  useAuth: () => ({ user: owner, loading: false, serverDown: false, logout: async () => {} }),
}));
vi.mock("./supabase", () => ({ supabase: { auth: { getSession: async () => ({ data: { session: null } }) } } }));
// The menu on a phone, opened.
vi.mock("react", async (original) => {
  const real = await original<typeof import("react")>();
  return { ...real, useState: (init: unknown) => real.useState(init === false ? true : init) };
});

const { NavBar } = await import("./components/NavBar");
const { Rail } = await import("./components/Rail");
const at = (path: string, el: ReactElement) => renderToStaticMarkup(createElement(StaticRouter, { location: path }, el));

describe("the closed rating task", () => {
  it.each([["the phone menu", NavBar], ["the desktop margin", Rail]])("has no link in %s, even for the owner", (_name, Menu) => {
    const html = at("/cases", createElement(Menu));
    expect(html).toContain('href="/cases"'); // the menu is open and signed in
    expect(html).toContain('href="/methodology"');
    expect(html).not.toContain("/decompose");
    expect(html).not.toContain("Rating task");
  });

  it("is named by no page but its own; an old bookmark goes to the front page", () => {
    const files = readdirSync("src", { recursive: true, encoding: "utf8" }).filter((f) => /\.tsx?$/.test(f) && !/\.test\./.test(f));
    const naming = files.flatMap((f) =>
      readFileSync(join("src", f), "utf8").split("\n").filter((l) => /["'`]\/decompose/.test(l)).map((l) => `${f}: ${l.trim()}`));
    expect(naming).toEqual(['App.tsx: <Route path="/decompose" element={<Navigate to="/" replace />} />']);
  });

  it("keeps its page for the day it opens again", () => {
    expect(existsSync("src/pages/Decompose.tsx")).toBe(true);
  });
});
