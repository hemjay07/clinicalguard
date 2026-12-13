import { useEffect, useRef, useState } from "react";
import type { FieldScene } from "./fieldGL";

// "Every line is checked" (design/REBUILD.md): the one 3D piece. It starts on case 708's nine lines (the
// mark) and pulls back, as the page scrolls, to every line check in the method pilot. The WebGL code loads
// only when the section is a screen away. No WebGL2: a flat still of the same field. Reduced motion: no
// scroll timeline, the whole field at once.
const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
type Mode = "idle" | "gl" | "still";

function progressOf(sec: HTMLElement) {
  const r = sec.getBoundingClientRect(), run = r.height - window.innerHeight;
  return run > 0 ? Math.min(1, Math.max(0, -r.top / run)) : 1;
}

// Renders on scroll and resize while the section is on screen; returns a cleanup.
function drive(sec: HTMLElement, scene: FieldScene, still: boolean, onPhase: (end: boolean) => void) {
  let raf = 0;
  const frame = () => { raf = 0; const p = still ? 1 : progressOf(sec); scene.render(p); onPhase(p > 0.5); };
  const ask = () => {
    const r = sec.getBoundingClientRect();
    if (!raf && r.bottom > 0 && r.top < window.innerHeight) raf = requestAnimationFrame(frame);
  };
  const onResize = () => { scene.resize(); ask(); };
  window.addEventListener("scroll", ask, { passive: true });
  window.addEventListener("resize", onResize);
  frame();
  return () => { window.removeEventListener("scroll", ask); window.removeEventListener("resize", onResize); cancelAnimationFrame(raf); };
}

export function PilotField({ total }: { total: string }) {
  const secRef = useRef<HTMLElement>(null);
  const glRef = useRef<HTMLCanvasElement>(null);
  const stillRef = useRef<HTMLCanvasElement>(null);
  const [mode, setMode] = useState<Mode>("idle");
  const [end, setEnd] = useState(false);
  const [still] = useState(reduced);

  useEffect(() => {
    const sec = secRef.current;
    if (!sec) return;
    let stop: (() => void) | undefined, scene: FieldScene | null = null, gone = false;
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      io.disconnect();
      import("./fieldGL").then(({ mountField, drawPoster }) => {
        if (gone || !glRef.current) return;
        scene = mountField(glRef.current);
        if (!scene) { setMode("still"); requestAnimationFrame(() => stillRef.current && drawPoster(stillRef.current)); setEnd(true); return; }
        setMode("gl");
        stop = drive(sec, scene, still, setEnd);
      }).catch(() => setMode("still"));
    }, { rootMargin: "100% 0px" });
    io.observe(sec);
    return () => { gone = true; io.disconnect(); stop?.(); scene?.dispose(); };
  }, [still]);

  return (
    <section id="field" ref={secRef} className={`cg-field${still ? " is-still" : ""}`} aria-labelledby="field-h">
      <div className="cg-field-stage">
        <div className="cg-field-head cg-wrap">
          <h2 id="field-h" className="cg-h2">Every line is checked.</h2>
          <p className="cg-field-lede">Each dot is one line of a doctor's checklist, checked against one AI answer.</p>
        </div>
        <div className="cg-field-frame">
          <canvas ref={glRef} className={mode === "still" ? "hidden" : ""} role="img"
            aria-label={`Case 708's nine checklist lines as dots: eight found in gpt-4o's answer, tuberculosis ringed in red. Pulled back: all ${total} line checks in the method pilot.`} />
          {mode === "still" && <canvas ref={stillRef} aria-hidden="true" />}
        </div>
        <p className="cg-field-cap cg-wrap" aria-live="off">
          <span className={end ? "" : "is-on"}>Case 708, gpt-4o's answer: 8 of 9 lines found. Tuberculosis was not.</span>
          <span className={end ? "is-on" : ""}><b>{total} line checks</b> in the method pilot: 16 cases, 3 AI answers each, gpt-4o judge, run 1.</span>
        </p>
      </div>
    </section>
  );
}
