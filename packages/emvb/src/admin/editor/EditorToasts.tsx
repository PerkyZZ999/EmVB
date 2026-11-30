import { editorText } from "./editor-language.ts";
import { Toasty, type createKumoToastManager } from "@cloudflare/kumo";
import * as React from "react";

/** Keeps toast ownership outside the full-screen editor's stacking context. */
export function EditorToasts({
  toastManager,
  children,
}: {
  toastManager: ReturnType<typeof createKumoToastManager>;
  children: React.ReactNode;
}) {
  const [container, setContainer] = React.useState<HTMLDivElement | null>(null);
  React.useLayoutEffect(() => {
    const element = document.createElement("div");
    element.setAttribute("data-emvb-toasts", "");
    document.body.append(element);
    setContainer(element);
    // W-1125: Kumo's toast close button has a fixed English name and no label prop.
    const close = editorText("Close");
    const observer = new MutationObserver(() => {
      for (const button of element.querySelectorAll('[data-kumo-part="close"]'))
        if (button.getAttribute("aria-label") !== close) button.setAttribute("aria-label", close);
    });
    observer.observe(element, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      element.remove();
    };
  }, []);

  return container ? (
    <Toasty container={container} toastManager={toastManager}>
      {children}
    </Toasty>
  ) : null;
}
