import * as fc from "fast-check";
import { CSS_INJECTION_CORPUS, XSS_CORPUS } from "../fixtures/xss.ts";

/**
 * Hostile strings for text, attribute, URL and style fields (W-1160): the fixed corpora in
 * `test/fixtures/xss.ts`, grammar-built tag/attribute/URL payloads, bidi and invisible
 * characters, lone surrogates, and very long strings. Every one must render as inert text.
 */

/** mXSS and parser-confusion fragments beyond the fixed corpus. */
const MARKUP = [
  '<noscript><p title="</noscript><img src=x onerror=alert(1)>">',
  "<svg><style><img src=x onerror=alert(1)></style></svg>",
  "<template><script>alert(1)</script></template>",
  "<textarea></textarea><script>alert(1)</script>",
  "<title></title><script>alert(1)</script>",
  "<form><math><mtext></form><form><mglyph><style></math><img src onerror=alert(1)>",
  '<a href="&#x6A;avascript:alert(1)">x</a>',
  "<base href=//evil.example>",
  "<meta http-equiv=refresh content=0;url=//evil.example>",
  "{{constructor.constructor('alert(1)')()}}",
  "${alert(1)}",
  "--><script>alert(1)</script>",
  "]]><script>alert(1)</script>",
];

/** URL forms a sanitizer must refuse or neutralise. */
const URLS = [
  "javascript:alert(1)",
  "JaVaScRiPt:alert(1)",
  " javascript:alert(1)",
  "java\tscript:alert(1)",
  "java\u0000script:alert(1)",
  "&#106;avascript:alert(1)",
  "data:text/html,<script>alert(1)</script>",
  "vbscript:msgbox(1)",
  "//evil.example/x",
  "/\\evil.example/x",
  "\\\\evil.example\\x",
  'https://evil.example/"onmouseover="alert(1)',
  "https://example.com/a b)'\"",
  "file:///etc/passwd",
];

/** CSS breakouts beyond the fixed corpus. */
const CSS = [
  "red;background:url(//evil.example)",
  "\\3c /style\\3e",
  "red}*{x:expression(alert(1))}",
  "red\\;}",
  "var(--x,red);}",
  "@charset 'x';",
  "image-set('//evil.example' 1x)",
  "\u0000",
];

/** Directional overrides, zero-width and other invisible or confusable code points. */
const UNICODE = [
  "‮evil‬",
  "⁦a⁩⁧b⁩",
  "​‌‍﻿",
  "\u0000\u0001\u001F\u007F",
  "\uD800",
  "\uDFFF",
  "é́́́",
  "\u{1F468}‍\u{1F469}‍\u{1F467}",
  "İıß",
  "  ",
  "�￾￿",
];

const tag = fc.constantFrom("script", "img", "svg", "iframe", "style", "a", "object", "math");
const event = fc.constantFrom("onerror", "onload", "onclick", "onfocus", "onmouseover");
const quote = fc.constantFrom("", "'", '"', "`");

/** `<tag event=alert(1)>` with assorted quoting and closers, built rather than listed. */
const builtMarkup = fc
  .tuple(fc.constantFrom("", ">", '">', "'>", "</h1>", "</p>"), tag, event, quote)
  .map(([closer, t, e, q]) => `${closer}<${t} ${e}=${q}alert(1)${q}>`);

/** Around the usual caps (MAX_TEXT_LENGTH is 2000), and well past them. */
const long = fc
  .tuple(
    fc.constantFrom("a", "é", "🙂", "<", "&", " "),
    fc.constantFrom(199, 200, 1999, 2000, 2001, 20_000),
  )
  .map(([ch, n]) => ch.repeat(n));

/** Any hostile string (markup, URL, CSS, unicode, very long). */
export const hostileText: fc.Arbitrary<string> = fc.oneof(
  fc.constantFrom(...XSS_CORPUS, ...MARKUP),
  builtMarkup,
  fc.constantFrom(...URLS),
  fc.constantFrom(...CSS_INJECTION_CORPUS, ...CSS),
  fc.constantFrom(...UNICODE),
  fc.string({ unit: "binary", maxLength: 16 }),
  long,
);

/** Hostile URLs only, for href/src fields. */
export const hostileUrl: fc.Arbitrary<string> = fc.oneof(
  fc.constantFrom(...URLS),
  fc.tuple(fc.constantFrom(...URLS), fc.constantFrom(...UNICODE)).map(([u, x]) => x + u),
);

/** Hostile CSS values only, for style fields. */
export const hostileCss: fc.Arbitrary<string> = fc.constantFrom(...CSS_INJECTION_CORPUS, ...CSS);
