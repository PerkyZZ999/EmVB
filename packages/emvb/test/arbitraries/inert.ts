import { THEME_BOOT_SCRIPT } from "../../src/core/render/theme-boot.ts";
import { sanitizeMediaUrl } from "../../src/core/sanitize/media-url.ts";

/**
 * Oracles for rendered output (W-1162), independent of the serializer: the HTML is parsed by the
 * DOM (happy-dom in `bun test`) and the CSS read as text. Each returns what it found wrong.
 */

const SCRIPT_URL = /^(?:javascript|vbscript|data:(?!image\/(?:png|jpeg|webp|gif|avif|svg\+xml)))/i;
const URL_ATTRS = new Set([
  "href",
  "src",
  "action",
  "formaction",
  "poster",
  "xlink:href",
  "srcset",
  "data",
]);

/** Problems in rendered HTML: anything that could run, or markup that came from text. */
export function htmlProblems(html: string): string[] {
  const problems: string[] = [];
  const template = document.createElement("template");
  template.innerHTML = html.split(THEME_BOOT_SCRIPT).join("");
  for (const el of template.content.querySelectorAll("*")) {
    const tag = el.tagName.toLowerCase();
    if (["script", "style", "object", "embed", "base", "meta", "link", "frame"].includes(tag)) {
      problems.push(`<${tag}>`);
    }
    for (const attr of el.attributes) {
      const name = attr.name.toLowerCase();
      if (name.startsWith("on") || name === "srcdoc" || name === "style") {
        problems.push(`<${tag} ${name}>`);
      }
      // As the URL parser: control characters and spaces around it go, tabs and newlines anywhere
      // (a space inside stays, so "java script:" is a relative path).
      // oxlint-disable-next-line no-control-regex -- control characters are what it strips
      const url = attr.value.replace(/^[\u0000- ]+|[\u0000- ]+$|[\t\n\r]/g, "");
      if (URL_ATTRS.has(name) && SCRIPT_URL.test(url)) problems.push(`<${tag} ${name}=${url}>`);
    }
  }
  return problems;
}

/** Problems in a rendered sheet: a way out of a rule or the `<style>`, or a resource it loads. */
export function cssProblems(css: string): string[] {
  const problems: string[] = [];
  const bare = css.replace(/"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'/g, '""');
  let depth = 0;
  for (const ch of bare) {
    if (ch === "{") depth++;
    if (ch === "}" && --depth < 0) problems.push("a } closes more than was opened");
  }
  if (depth !== 0) problems.push(`${depth} block(s) left open`);
  for (const bad of [/</, /@import/i, /expression\(/i, /javascript:/i, /\/\*/]) {
    if (bad.test(css)) problems.push(`contains ${bad.source}`);
  }
  for (const m of css.matchAll(/url\(\s*(["']?)(.*?)\1\s*\)/g)) {
    const url = m[2] ?? "";
    if (!url.startsWith("#") && sanitizeMediaUrl(url) !== url) problems.push(`url(${url})`);
  }
  return problems;
}
