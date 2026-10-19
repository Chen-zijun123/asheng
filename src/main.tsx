import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { ReminderWindow } from "./modules/ReminderWindow";
import { CompanionFloatingWindow } from "./modules/CompanionFloatingWindow";

if (/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)) {
  document.documentElement.classList.add("mobile-runtime");
}

// Apply transparency before React mounts to avoid a white WebView2 flash in
// the dedicated always-on-top widget window.
if (window.location.hash === "#floating" || new URLSearchParams(window.location.search).get("window") === "floating") {
  document.documentElement.classList.add("floating-runtime");
}

const isReminderWindow = window.location.hash === "#reminder" || new URLSearchParams(window.location.search).get("window") === "reminder";
if (isReminderWindow) document.documentElement.classList.add("reminder-runtime");
const isCompanionWindow = window.location.hash === "#companion" || new URLSearchParams(window.location.search).get("window") === "companion";
if (isCompanionWindow) document.documentElement.classList.add("companion-runtime");

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    {isReminderWindow ? <ReminderWindow /> : isCompanionWindow ? <CompanionFloatingWindow /> : <App />}
  </React.StrictMode>,
);
