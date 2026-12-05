import { editorText } from "../editor/editor-language.ts";
import { RequireEditor } from "../access/RequireEditor.tsx";
import { defaultFetcher, type Fetcher } from "../api.ts";
import { EmvbDataCard } from "./EmvbData.tsx";
import { PageList } from "./PageList.tsx";
import { SetupShell } from "./SetupShell.tsx";

/** "Visual pages" (`/pages`): setup states, then the page list. */
export function PagesPage({ fetcher = defaultFetcher }: { fetcher?: Fetcher }) {
  return (
    <RequireEditor fetcher={fetcher}>
      {(role) => (
        <SetupShell
          fetcher={fetcher}
          role={role}
          page="pages"
          title="Pages VisualBuilder"
          keptNote={editorText("Existing pages are kept.")}
        >
          <div data-emvb-setup="ready" className="emvb-pages">
            <PageList fetcher={fetcher} />
            <EmvbDataCard fetcher={fetcher} role={role} />
          </div>
        </SetupShell>
      )}
    </RequireEditor>
  );
}
