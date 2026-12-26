// Runs one function component without a DOM: enough of useState, useEffect,
// useRef and useMemo to drive the authoring page's effects from a node test.
// Use with vi.mock("react", () => hooks).

type Cell = { value?: any; deps?: unknown[]; cleanup?: void | (() => void) };

let cells: Cell[] = [];
let at = 0;
let dirty = false;
let pending: (() => void)[] = [];
let component: (() => any) | null = null;
let tree: any = null;

const changed = (a?: unknown[], b?: unknown[]) => !a || !b || a.length !== b.length || a.some((x, i) => !Object.is(x, b[i]));

function useState(init: any) {
  const i = at++;
  if (!cells[i]) cells[i] = { value: typeof init === "function" ? init() : init };
  const set = (next: any) => {
    const value = typeof next === "function" ? next(cells[i].value) : next;
    if (!Object.is(value, cells[i].value)) { cells[i].value = value; dirty = true; }
  };
  return [cells[i].value, set];
}

function useRef(init: any) {
  const i = at++;
  if (!cells[i]) cells[i] = { value: { current: init } };
  return cells[i].value;
}

function useMemo(fn: () => any, deps: unknown[]) {
  const i = at++;
  if (!cells[i] || changed(cells[i].deps, deps)) cells[i] = { value: fn(), deps };
  return cells[i].value;
}

function useEffect(fn: () => void | (() => void), deps?: unknown[]) {
  const i = at++;
  if (cells[i] && !changed(cells[i].deps, deps)) return;
  const old = cells[i]?.cleanup;
  cells[i] = { deps };
  pending.push(() => { if (old) old(); cells[i].cleanup = fn(); });
}

export const hooks = {
  useState, useRef, useMemo, useEffect,
  useCallback: (fn: any, deps: unknown[]) => useMemo(() => fn, deps),
};

function render() {
  dirty = false;
  at = 0;
  pending = [];
  tree = component!();
  const run = pending;
  pending = [];
  run.forEach((f) => f());
}

export function settle() {
  for (let n = 0; n < 50 && (dirty || !tree); n++) render();
}

export const lastTree = () => tree;

export function mount(c: () => any) {
  cells = []; tree = null; component = c; dirty = false;
  settle();
}

export function unmount() {
  cells.forEach((c) => { if (c?.cleanup) c.cleanup(); });
  component = null;
}

// The props of the first element in the rendered tree that has this prop.
export function propsWith(prop: string, node: any = tree): any {
  if (!node || typeof node !== "object") return null;
  if (Array.isArray(node)) {
    for (const child of node) { const hit = propsWith(prop, child); if (hit) return hit; }
    return null;
  }
  if (node.props && prop in node.props) return node.props;
  return propsWith(prop, node.props?.children ?? null);
}
