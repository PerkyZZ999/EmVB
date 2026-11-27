const FORM = "form.emvb-loop-filters";
const GROUP = "[data-emvb-loop-filter]";
const INSTANT = "[data-emvb-loop-instant]";
const RESULTS = ":scope > [data-emvb-loop-results]";
const HIDDEN = 'input[type="hidden"]';
const PAGE_STYLES = "style[data-emvb-page-styles]";

function matchingGroup(root: ParentNode, selector: string): Element | undefined {
  const groups = root.querySelectorAll(selector);
  return groups.length === 1 ? groups[0] : undefined;
}

function syncHiddenFields(next: ParentNode) {
  for (const group of document.querySelectorAll(GROUP)) {
    const id = group.getAttribute("data-emvb-loop-filter") ?? "";
    const current = group.querySelector(`:scope > ${FORM}`);
    const updated = matchingGroup(
      next,
      `[data-emvb-loop-filter="${CSS.escape(id)}"]`,
    )?.querySelector(`:scope > ${FORM}`);
    if (!current || !updated) continue;
    // A preserved query parameter can have the same name as a property of HTMLFormElement.
    for (const input of Element.prototype.querySelectorAll.call(current, HIDDEN)) input.remove();
    Element.prototype.prepend.call(
      current,
      ...Element.prototype.querySelectorAll.call(updated, HIDDEN),
    );
  }
}

function hostStyles(root: ParentNode) {
  return Array.from(
    root.querySelectorAll("style:not([data-emvb-page-styles], [data-vite-dev-id])"),
    (style) => style.textContent,
  );
}

// A Loop can reveal a previously unused type or a newly visible element's local style.
// Host or theme-part styles must already agree, since only the EmVBPage styles can be replaced.
function syncPageStyles(next: ParentNode): boolean {
  const currentHost = hostStyles(document);
  const nextHost = hostStyles(next);
  if (currentHost.length !== nextHost.length || currentHost.some((css, i) => css !== nextHost[i]))
    return false;
  const current = document.querySelectorAll(PAGE_STYLES);
  const styles = next.querySelectorAll(PAGE_STYLES);
  if (current.length !== styles.length) return false;
  for (const [i, style] of current.entries()) {
    const css = styles[i]?.textContent;
    if (style.textContent !== css) style.textContent = css ?? "";
  }
  return true;
}

export function initLoopFilters() {
  let pending: { request: AbortController; results: Element } | undefined;
  let changedHistory = false;
  // A back/forward visit needs every Loop to agree with the URL again.
  addEventListener("popstate", () => {
    if (changedHistory) location.reload();
  });
  document.addEventListener("submit", async (event) => {
    const form = event.target;
    if (!(form instanceof HTMLFormElement) || event.defaultPrevented) return;
    const [, group] = event.composedPath();
    if (!(group instanceof Element) || !group.matches(INSTANT)) return;
    if (group.querySelector(`:scope > ${FORM}`) !== form) return;
    const id = group.getAttribute("data-emvb-loop-filter");
    const action = Element.prototype.getAttribute.call(form, "action");
    if (!id || !action) return;
    const results = group.querySelector(RESULTS);
    const status = group.querySelector(":scope > [data-emvb-loop-status]");
    const selector = `[data-emvb-loop-filter="${CSS.escape(id)}"]`;
    if (!results || !status || matchingGroup(document, selector) !== group) return;
    const url = new URL(action, location.href);
    if (url.origin !== location.origin || url.pathname !== location.pathname) return;
    for (const [name, value] of new FormData(form)) {
      if (typeof value === "string") url.searchParams.append(name, value);
    }
    url.hash = location.hash;
    event.preventDefault();
    pending?.request.abort();
    pending?.results.removeAttribute("aria-busy");
    const request = new AbortController();
    pending = { request, results };
    results.setAttribute("aria-busy", "true");
    status.textContent = "";
    try {
      const response = await fetch(url, { signal: request.signal, redirect: "error" });
      if (!response.ok || !response.headers.get("content-type")?.startsWith("text/html")) {
        location.assign(url);
        return;
      }
      const page = document.createElement("template");
      page.innerHTML = await response.text();
      if (request.signal.aborted) return;
      const next = matchingGroup(page.content, selector);
      const replacement = next?.querySelector(RESULTS);
      if (
        !next?.matches(INSTANT) ||
        !replacement ||
        replacement.querySelector("script, iframe, astro-island, [data-emvb-sticky-hide]") ||
        document.querySelector(".emvb-toc") ||
        !syncPageStyles(page.content)
      ) {
        location.assign(url);
        return;
      }
      results.replaceWith(replacement);
      syncHiddenFields(page.content);
      if (url.href !== location.href) {
        history.pushState(history.state, "", url);
        changedHistory = true;
      }
      status.textContent = status.getAttribute("data-emvb-loop-status") || "Results updated.";
    } catch {
      if (!request.signal.aborted) location.assign(url);
    } finally {
      if (pending?.request === request) {
        pending = undefined;
        results.removeAttribute("aria-busy");
      }
    }
  });
}
