import { editorText } from "../editor-language.ts";
import * as React from "react";
import type { Deletion } from "../restore-deleted.ts";
import type { DesignSystem, LayoutNode, EditorDevice } from "../../../core/index.ts";
import type { Fetcher } from "../../api.ts";
import type { EditorAction, EditorState } from "../store.ts";
import { ElementPanel } from "./ElementPanel.tsx";
import type { ItemActions } from "./settings/ItemList.tsx";
import type { StyleStateChoice } from "./settings/StateSwitcher.tsx";
import { PageSettings } from "./PageSettings.tsx";
import { LanguagesSection } from "./LanguagesSection.tsx";
import { PAGES_COLLECTION } from "../../../constants.ts";
import { SiteStylesDrawer } from "./SiteStylesDrawer.tsx";
import { FillMemoryContext } from "./settings/BackgroundFill.tsx";
import type { FillMemory } from "./settings/background-mode.ts";

/** The right panel: Site styles when open, else the selected element's settings, else page settings. */
export function SettingsPanel({
  state,
  latest,
  dispatch,
  selectedNode,
  siteStylesOpen,
  onCloseSiteStyles,
  onDesignChange,
  onPublishStyles,
  onCompareStyles,
  onStyleHistory,
  onDesignItemDeleted,
  fetcher,
  formsAvailable,
  rejection,
  slugError,
  onSlugEdit,
  kind,
  translatable = false,
  onStyleState,
  device = "desktop",
  items,
}: {
  state: EditorState;
  latest: React.RefObject<EditorState>;
  dispatch: React.Dispatch<EditorAction>;
  selectedNode: LayoutNode | null | undefined;
  siteStylesOpen: boolean;
  onCloseSiteStyles: () => void;
  onDesignChange: (design: DesignSystem) => Promise<void>;
  onPublishStyles: () => Promise<void>;
  onCompareStyles?: (() => void) | undefined;
  onStyleHistory?: (() => void) | undefined;
  /** W-252: a variable or class deleted from Site styles, so undo can put it back. */
  onDesignItemDeleted?: (deletion: Deletion) => void;
  fetcher: Fetcher;
  formsAvailable: boolean;
  rejection: string | null;
  slugError: string | null;
  onSlugEdit: () => void;
  kind: "page" | "theme-part";
  /** W-936: an EmVB page (not field mode) offers its other languages. */
  translatable?: boolean;
  /** The Style tab's chosen state, for the canvas preview (W-089). */
  onStyleState?: (nodeId: string, state: StyleStateChoice) => void;
  /** Which device's styles the Style tab edits (W-096). */
  device?: EditorDevice;
  /** Accordion and Tabs item actions (W-130). */
  items?: ItemActions;
}) {
  const fillMemory = React.useMemo(() => new Map<string, FillMemory>(), []);
  return (
    <aside
      className="emvb-panel emvb-panel-right"
      aria-label={editorText(
        siteStylesOpen ? "Site styles" : selectedNode ? "Element settings" : "Page settings",
      )}
    >
      {siteStylesOpen ? (
        <SiteStylesDrawer
          design={state.design}
          layout={state.page.layout}
          onDesignChange={onDesignChange}
          unpublished={state.designUnpublished === true}
          published={state.publishedDesign}
          onPublishStyles={onPublishStyles}
          onCompareStyles={onCompareStyles}
          onStyleHistory={onStyleHistory}
          {...(onDesignItemDeleted ? { onDeleted: onDesignItemDeleted } : {})}
          onLayoutChange={(layout) =>
            dispatch({
              type: "apply-arranged",
              layout,
              selected: latest.current.selectedId ?? layout.root.id,
            })
          }
          onClose={onCloseSiteStyles}
          fetcher={fetcher}
        />
      ) : selectedNode ? (
        <FillMemoryContext.Provider value={fillMemory}>
          <ElementPanel
            key={selectedNode.id}
            node={selectedNode}
            layout={state.page.layout}
            design={state.design}
            rejection={rejection}
            fetcher={fetcher}
            formsAvailable={formsAvailable}
            onChange={(node: LayoutNode) =>
              dispatch({ type: "update-node", id: node.id, update: () => node })
            }
            onDesignChange={onDesignChange}
            onSelect={(id) => dispatch({ type: "select", id })}
            onStyleState={onStyleState}
            device={device}
            items={items}
            partType={state.page.partType}
            onArrange={(run) => {
              const layout = state.page.layout;
              if (!layout) return;
              const result = run(layout);
              if (result.ok) {
                dispatch({
                  type: "apply-arranged",
                  layout: result.layout,
                  selected: result.selected,
                });
              }
            }}
          />
        </FillMemoryContext.Provider>
      ) : (
        <PageSettings
          page={state.page}
          slugError={slugError}
          kind={kind}
          fetcher={fetcher}
          {...(translatable && kind === "page"
            ? {
                languages: (
                  <LanguagesSection
                    fetcher={fetcher}
                    collection={PAGES_COLLECTION}
                    entryId={state.id}
                    title={state.page.title}
                    slug={state.page.slug}
                    layout={state.page.layout}
                  />
                ),
              }
            : {})}
          onChange={(patch) => {
            if (patch.slug !== undefined) onSlugEdit();
            dispatch({ type: "set-page", patch });
          }}
        />
      )}
    </aside>
  );
}
