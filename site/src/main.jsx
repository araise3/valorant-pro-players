import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "flag-icons/css/flag-icons.min.css";
import "./index.css";
import App from "./App.jsx";

// Last input type, for index.css: keyboard focus gets a background tint, mouse focus nothing.
const setInput = (type) => { document.documentElement.dataset.input = type; };
setInput("mouse");
addEventListener("pointerdown", () => setInput("mouse"), true);
addEventListener("keydown", (e) => { if (!["Shift", "Control", "Alt", "Meta"].includes(e.key)) setInput("keyboard"); }, true);

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
