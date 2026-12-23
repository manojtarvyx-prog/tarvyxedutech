import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./index.css";
import { currentPortal, portalLoginPath, redirectUrlForWrongPortal } from "@/utils/portalHost";

// Vercel serves one SPA shell across student/teacher/parent/admin subdomains.
// Enforce the matching portal subdomain and login route before the router fetches page data.
const { pathname, search, hash } = window.location;
const portal = currentPortal();
let redirecting = false;

if (portal) {
  if (/^\/(?:login\/?)?$/.test(pathname)) {
    const login = portalLoginPath(portal.role);
    if (pathname !== login) {
      window.history.replaceState(window.history.state, "", login + search + hash);
    }
  } else {
    const target = redirectUrlForWrongPortal(pathname + search + hash);
    if (target) {
      redirecting = true;
      window.location.replace(target);
    }
  }
}

if (!redirecting) {
  ReactDOM.createRoot(document.getElementById("root")!).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>
  );
}
