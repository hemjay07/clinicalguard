// The phone menu lies over the page. With a keyboard or a screen reader: Escape
// must not drop the reader at the top of the page, and moving on past the last
// link must not leave the menu lying over the thing now in focus.
// Drives the real NavBar through testHarness.ts.

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const env = vi.hoisted(() => {
  const heard = new Map<string, Set<(e: any) => void>>();
  const g = globalThis as any;
  g.window = g.window ?? {};
  g.document = {
    addEventListener: (name: string, f: (e: any) => void) => { if (!heard.has(name)) heard.set(name, new Set()); heard.get(name)!.add(f); },
    removeEventListener: (name: string, f: (e: any) => void) => { heard.get(name)?.delete(f); },
  };
  return { heard };
});

vi.mock("react", async () => {
  const actual = await vi.importActual<any>("react");
  const { hooks } = await import("./testHarness");
  return { ...actual, default: { ...actual, ...hooks }, ...hooks };
});
vi.mock("react-router-dom", () => ({
  Link: () => null, NavLink: () => null,
  useLocation: () => ({ pathname: "/about" }),
  useNavigate: () => () => {},
}));
vi.mock("./AuthContext", () => ({ useAuth: () => ({ user: null, logout: async () => {} }) }));
vi.mock("./components/Mark", () => ({ Mark: () => null, drawMarkOnce: () => false }));
vi.mock("./authorView", () => ({ getAuthorView: () => "guided", setAuthorView: () => {}, subscribeAuthorView: () => () => {} }));

const { mount, unmount, settle, propsWith, lastTree } = await import("./testHarness");
const { NavBar } = await import("./components/NavBar");

const button = () => propsWith("aria-expanded");
const isOpen = () => button()["aria-expanded"] === true;
const say = (name: string, e: object) => { [...(env.heard.get(name) ?? [])].forEach((f) => f(e)); settle(); };
// The element in the page that carries this prop, to stand in for what the browser would give its ref.
function element(prop: string, node: any = lastTree()): any {
  if (!node || typeof node !== "object") return null;
  if (Array.isArray(node)) { for (const c of node) { const hit = element(prop, c); if (hit) return hit; } return null; }
  if (node.props && prop in node.props) return node;
  return element(prop, node.props?.children ?? null);
}
let focused = 0;
function open() {
  mount(() => NavBar({}));
  button().onClick(); settle();
  expect(isOpen()).toBe(true);
  lastTree().ref.current = { contains: (n: unknown) => n === "in the menu" };
  const b = element("aria-expanded");
  if (b.ref) b.ref.current = { focus: () => { focused++; } };
}

beforeEach(() => { focused = 0; env.heard.clear(); });
afterEach(() => { unmount(); });

describe("the phone menu with a keyboard", () => {
  it("Escape closes it and puts the keyboard back on the menu button", () => {
    open();
    say("keydown", { key: "Escape" });
    expect(isOpen()).toBe(false);
    expect(focused).toBe(1);
  });

  it("closes when the keyboard moves on to the page under it", () => {
    open();
    say("focusin", { target: "in the menu" });
    expect(isOpen()).toBe(true);
    say("focusin", { target: "a link on the page" });
    expect(isOpen()).toBe(false);
    expect(focused).toBe(0);
  });

  it("a press outside still closes it, and a press inside does not", () => {
    open();
    say("pointerdown", { target: "in the menu" });
    expect(isOpen()).toBe(true);
    say("pointerdown", { target: "the page" });
    expect(isOpen()).toBe(false);
  });

  it("the menu button names the menu it opens", () => {
    open();
    expect(button()["aria-controls"]).toBe("site-menu");
    expect(element("id")?.props.id).toBe("site-menu");
  });
});
