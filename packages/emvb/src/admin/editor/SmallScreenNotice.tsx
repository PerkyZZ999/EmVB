import { editorText } from "./editor-language.ts";
import { Button, Empty } from "@cloudflare/kumo";
import { DesktopIcon } from "@phosphor-icons/react";
import { useEditorHost } from "./host.ts";

export function SmallScreenNotice() {
  const { back } = useEditorHost();
  return (
    <div className="emvb-state emvb-small-screen" data-emvb-small-screen="">
      <Empty
        icon={<DesktopIcon size={32} aria-hidden="true" />}
        title={editorText("EmVB needs a larger screen")}
        description={editorText(
          "The editor works on screens at least 1024 px wide, and 1280 px or wider is best.",
        )}
        contents={
          <Button variant="secondary" onClick={back.go}>
            {editorText("Back to {label}", { label: editorText(back.label) })}
          </Button>
        }
      />
    </div>
  );
}
