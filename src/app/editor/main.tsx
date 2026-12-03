import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { bootLang } from "@/shared/i18n/locale";
import Editor from "./Editor";
import "./editor.css";

// come up in the language the app last ran in, so there is no English flash
void bootLang().then(() =>
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <Editor />
    </StrictMode>,
  ),
);
