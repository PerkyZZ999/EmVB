import { CODE_LANGUAGES, type CodeBlockNode } from "../schema/layout.ts";
import type { VNode } from "../render/vnode.ts";
import type { ElementDefinition } from "./definition.ts";

const LANGUAGE_LABELS = {
  plain: "Plain text",
  javascript: "JavaScript",
  typescript: "TypeScript",
  html: "HTML",
  css: "CSS",
  json: "JSON",
} as const;

const JAVASCRIPT =
  /(?<comment>\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$))|(?<string>"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`)|(?<keyword>\b(?:async|await|break|case|catch|class|const|continue|default|else|export|extends|false|finally|for|from|function|if|import|in|interface|let|new|null|of|return|switch|this|throw|true|try|type|undefined|var|while|yield)\b)|(?<number>\b\d+(?:\.\d+)?\b)/g;
const HIGHLIGHT = {
  javascript: JAVASCRIPT,
  typescript: JAVASCRIPT,
  json: /(?<string>"(?:\\.|[^"\\\n])*")|(?<number>-?\b\d+(?:\.\d+)?(?:[eE][+-]?\d+)?\b)|(?<keyword>\b(?:true|false|null)\b)/g,
  html: /(?<comment><!--[\s\S]*?(?:-->|$))|(?<keyword><\/?[a-z][\w:-]*)|(?<string>"[^"\n]*"|'[^'\n]*')/gi,
  css: /(?<comment>\/\*[\s\S]*?(?:\*\/|$))|(?<string>"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*')|(?<keyword>@[\w-]+|[-\w]+(?=\s*:))|(?<number>\b\d+(?:\.\d+)?(?:[a-z]+|%)?)/gi,
};

/** Keep source in text nodes so both the canvas and the HTML serializer escape it. */
function highlighted(
  code: string,
  language: CodeBlockNode["props"]["language"],
): VNode["children"] {
  if (!language || language === "plain") return [code];
  const children: VNode["children"] = [];
  let offset = 0;
  for (const match of code.matchAll(HIGHLIGHT[language])) {
    if (match.index > offset) children.push(code.slice(offset, match.index));
    const kind = match.groups?.["comment"]
      ? "comment"
      : match.groups?.["string"]
        ? "string"
        : match.groups?.["keyword"]
          ? "keyword"
          : "number";
    children.push({ tag: "span", attrs: { class: `emvb-code-${kind}` }, children: [match[0]] });
    offset = match.index + match[0].length;
  }
  if (offset < code.length) children.push(code.slice(offset));
  return children;
}

export const codeBlock: ElementDefinition<CodeBlockNode> = {
  baseCss:
    ".emvb-code-block{margin:0;max-width:100%;min-width:0;overflow:auto;tab-size:4;padding:1em;border-radius:.375em;background:#172033;color:#f1f5f9;font:0.9rem/1.6 ui-monospace,monospace}" +
    ".emvb-code-block:focus-visible{outline:2px solid currentColor;outline-offset:2px}.emvb-code-block code{font:inherit;white-space:pre}" +
    ".emvb-code-keyword{color:#c4b5fd}.emvb-code-string{color:#a7f3d0}.emvb-code-number{color:#fcd34d}.emvb-code-comment{color:#bdc9d8}",
  defaults: () => ({ type: "code-block", props: { code: "" } }),
  descriptor: {
    type: "code-block",
    name: "Code block",
    group: "content",
    defaultTab: "content",
    fields: [
      { key: "code", kind: "textarea", label: "Code" },
      {
        key: "language",
        kind: "select",
        label: "Language",
        optional: true,
        options: CODE_LANGUAGES.map((value) => ({ value, label: LANGUAGE_LABELS[value] })),
      },
    ],
  },
  build: ({ props }, attrs) => ({
    tag: "pre",
    attrs: {
      ...attrs,
      role: "region",
      tabindex: "0",
      "aria-label": `${LANGUAGE_LABELS[props.language ?? "plain"]} code block`,
    },
    children: [{ tag: "code", attrs: {}, children: highlighted(props.code, props.language) }],
  }),
};
