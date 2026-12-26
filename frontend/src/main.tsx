import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App";
import { recall, remember } from "./storage";
import "./index.css";

// After a deploy, the page files an open tab would load next are gone, and the
// whole page goes blank. Load the new site at the same address instead, at most
// once in five minutes (a slow phone can take half a minute to come round
// again), and never if that cannot be remembered.
window.addEventListener("vite:preloadError", () => {
  const now = String(Date.now());
  if (Number(now) - Number(recall("session", "cg_reloaded") ?? 0) < 300_000) return;
  remember("session", "cg_reloaded", now);
  if (recall("session", "cg_reloaded") === now) window.location.reload();
});

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </React.StrictMode>
);
