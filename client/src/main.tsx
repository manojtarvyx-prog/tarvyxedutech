import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./index.css";

// Vercel serves one SPA shell. Select the portal before the router requests page data.
const { hostname, pathname, search, hash } = window.location;
const portal = /^(student|teacher|parent|admin)\.tarvyxedutech\.tarvyxmindsystems\.com$/i.exec(hostname)?.[1]?.toLowerCase();
if (portal && /^\/(?:login\/?)?$/.test(pathname)) {
  const login = portal === "student" ? "/login" : `/${portal}/login`;
  if (pathname !== login) {
    window.history.replaceState(window.history.state, "", login + search + hash);
  }
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
