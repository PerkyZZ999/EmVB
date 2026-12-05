// W-1167: what keeps a rule after a tricky token scoped (Stryker survivors on css/scope.ts). A
// rule left unscoped styles the whole host page, so each case checks the rule after it.
import { describe, expect, test } from "bun:test";
import { cssScopeToken, scopeCss, scopeExtensionCss, scopeWrapperCss } from "./scope.ts";

const S = ":where(.emvb-s-t1) ";

describe("scoping reads past what can hide a brace (W-1167)", () => {
  test.each([
    ["an unquoted url() with a brace", ".a{background:url(x}y.png)}"],
    ["an upper-case URL()", ".a{background:URL(x}y.png)}"],
    ["a url() with a space first", ".a{background:url( x}y.png)}"],
    ["a string with an escaped quote", '.a{content:"x\\"}"}'],
    ["a comment with a brace", "/* { */.a{color:blue}"],
    ["a statement at-rule", "@import url(x.css);.a{color:blue}"],
  ])("%s keeps the next rule scoped", (_label, first) => {
    expect(scopeCss(`${first} .b{color:red}`, "t1")).toMatch(
      /\}:where\(\.emvb-s-t1\) \.b\{color:red\}$/,
    );
    expect(scopeExtensionCss(`${first} p{color:red}`, "t1")).toMatch(
      / :where\(\.emvb-ext--t1\) p\{color:red\}$/,
    );
  });

  test("rules inside and after @media are both scoped", () => {
    expect(scopeCss("@media (min-width:1px){.b{color:red}} .c{color:blue}", "t1")).toBe(
      `@media (min-width:1px){${S}.b{color:red}}${S}.c{color:blue}`,
    );
  });
});

describe("scope tokens and the wrapper (W-1167)", () => {
  test("a token keeps id characters, replaces the rest, and stops at 80", () => {
    expect(cssScopeToken("a b.c")).toBe("a_b_c");
    expect(cssScopeToken("x".repeat(100))).toBe("x".repeat(80));
    expect(cssScopeToken("")).toBeUndefined();
    expect(scopeWrapperCss()).toBe(":where(.emvb-scope){display:contents}");
  });
});
