// Markdown to HTML for the note page. The text comes from web pages, tweets and
// AI answers, and Markdown may hold raw HTML, so what could run, restyle the
// page or ask for input is taken out before it is shown.

import DOMPurify from "dompurify";
import { Marked } from "marked";

// the boxes of a task list become characters, so the page needs no form fields
const marked = new Marked({ renderer: { checkbox: ({ checked }) => (checked ? "☑" : "☐") } });

export function toHtml(markdown) {
  // without a browser DOMPurify returns the HTML as it came, so show nothing
  if (!DOMPurify.isSupported) return "";
  return DOMPurify.sanitize(marked.parse(markdown), {
    USE_PROFILES: { html: true }, // no SVG, no MathML
    FORBID_TAGS: ["style", "form", "input", "textarea", "select", "button", "dialog"],
    FORBID_ATTR: ["style", "class", "id"],
  });
}
