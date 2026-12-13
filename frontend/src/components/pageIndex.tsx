import { createContext, useContext, useEffect, useState } from "react";
import type { ReactNode } from "react";

// The margin index (design/REBUILD.md): a page lists its own parts and the rail shows them under the mark.
// Pages that know their current part pass `active` (the authoring steps); otherwise the rail follows the
// section in view. An item with onSelect is a button (the case outline jumps between steps); level 1 items
// sit under their group and show whether they are answered; `current` marks the group being worked on.
export type IndexItem = { id: string; label: string; onSelect?: () => void; level?: 0 | 1; filled?: boolean; current?: boolean };
type IndexState = { items: IndexItem[]; active: string | null };
type Ctx = { state: IndexState; setItems: (items: IndexItem[]) => void; setActive: (id: string | null) => void };
const PageIndexContext = createContext<Ctx | null>(null);

export function PageIndexProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<IndexState>({ items: [], active: null });
  const value: Ctx = {
    state,
    setItems: (items) => setState((s) => ({ ...s, items })),
    setActive: (active) => setState((s) => ({ ...s, active })),
  };
  return <PageIndexContext.Provider value={value}>{children}</PageIndexContext.Provider>;
}

export function usePageIndex(items: IndexItem[], active: string | null = null) {
  const ctx = useContext(PageIndexContext);
  const key = items.map((i) => `${i.id}:${i.label}:${i.level ?? 0}:${i.filled ? 1 : 0}:${i.current ? 1 : 0}`).join("|");
  // The list is compared by content (key), not identity, so pages can pass a literal.
  useEffect(() => { ctx?.setItems(items); }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { ctx?.setActive(active); }, [active]); // eslint-disable-line react-hooks/exhaustive-deps
  // Cleared when the page goes, not on every change, so a new list never drops the active step.
  useEffect(() => () => { ctx?.setItems([]); ctx?.setActive(null); }, []); // eslint-disable-line react-hooks/exhaustive-deps
}

export function usePageIndexState(): IndexState {
  return useContext(PageIndexContext)?.state ?? { items: [], active: null };
}
