import * as React from "react";
import { editorText } from "../../editor-language.ts";
import { bindingMultiline } from "../../../../core/data/bindings.ts";
import {
  BIND_SOURCES,
  BIND_SOURCE_LABELS,
  POST_BIND_KEYS,
  SITE_BIND_KEYS,
  bindableFields,
  boundValue,
  resolveBinding,
  withBinding,
  type BindSource,
  type Binding,
  type LayoutNode,
  type ThemePostFields,
} from "../../../../core/index.ts";
import { siteOrigin, useLiveData } from "../../live-data.tsx";
import { isCommitEnter } from "../../ime.ts";
import { PanelSelect } from "./PanelSelect.tsx";

const KEY = /^[A-Za-z][A-Za-z0-9_.-]{0,63}$/;
const STATIC = "static";

/** Suggested keys for a source; any other key can be typed. */
function suggestions(source: BindSource, site: Readonly<Record<string, string>>): string[] {
  if (source === "post") return POST_BIND_KEYS.map((k) => k.key);
  if (source === "site") {
    return [...new Set([...SITE_BIND_KEYS.map((k) => k.key), ...Object.keys(site)])];
  }
  return [];
}

/** "Text source" as W-1116 named it, else the general template. */
const sourceLabel = (label: string) => {
  const named = editorText(`${label} source`);
  return named === `${label} source`
    ? editorText("{label} source", { label: editorText(label) })
    : named;
};

const firstKey = (source: BindSource) =>
  source === "post" ? "title" : source === "site" ? "title" : "ref";

/**
 * Dynamic data (W-307): bind a text, image or link field to a post field, a site setting or a
 * URL parameter. The field's typed value is the fallback, and the live value shows here and on
 * the canvas while you edit.
 */
export function BindingsEditor({
  node,
  onChange,
  post,
}: {
  node: LayoutNode;
  onChange: (node: LayoutNode) => void;
  /** The post the canvas shows (a sample outside a post template). */
  post?: ThemePostFields;
}) {
  const fields = bindableFields(node.type);
  const live = useLiveData();
  if (fields.length === 0) return null;
  const listId = `emvb-bind-keys-${node.id}`;
  return (
    <section className="emvb-bind" data-emvb-bindings="" aria-labelledby={`${listId}-title`}>
      <h3 className="emvb-bind-title" id={`${listId}-title`}>
        {editorText("Dynamic data")}
      </h3>
      <p className="emvb-helper">
        {editorText(
          "Show live data instead of the typed value. The typed value is used when there is none.",
        )}
      </p>
      {fields.map((field) => {
        const binding = node.bind?.[field.key];
        const source = binding?.source;
        const data = { post, site: live.site, params: live.params, origin: siteOrigin() };
        const value = binding
          ? boundValue(field, binding, data, bindingMultiline(node, field.key))
          : undefined;
        // W-307: a value that exists but is refused (another site, or an unsafe URL).
        const refused =
          binding !== undefined &&
          value === undefined &&
          resolveBinding(binding, data) !== undefined;
        const offSiteOption = binding?.source === "param" && field.kind !== "text";
        const selectId = `${listId}-${field.key}`;
        return (
          <div className="emvb-bind-row" key={field.key} data-emvb-bind-field={field.key}>
            {/* "Text source", not "Text": the field's own input is already named "Text". */}
            <label className="emvb-bind-label" id={`${selectId}-label`}>
              {sourceLabel(field.label)}
            </label>
            <PanelSelect
              labelledBy={`${selectId}-label`}
              value={source ?? STATIC}
              data={{ "data-emvb-bind-source": field.key }}
              options={[
                { value: STATIC, label: editorText("Typed value") },
                ...BIND_SOURCES.map((s) => ({
                  value: s,
                  label: editorText(BIND_SOURCE_LABELS[s]),
                })),
              ]}
              onChange={(next) => {
                if (next === STATIC) onChange(withBinding(node, field.key, undefined));
                else {
                  const src = next as BindSource;
                  onChange(withBinding(node, field.key, { source: src, key: firstKey(src) }));
                }
              }}
            />
            {/* UX-039: unbound, the source select is the row's last child and spans it. */}
            {binding && (
              <BindKeyInput
                fieldLabel={editorText(field.label)}
                binding={binding}
                listId={`${selectId}-keys`}
                options={suggestions(binding.source, live.site)}
                onCommit={(key) => onChange(withBinding(node, field.key, { ...binding, key }))}
              />
            )}
            {binding && (
              <p className="emvb-bind-live" data-emvb-bind-live="">
                {refused ? (
                  <>
                    {editorText(
                      offSiteOption && !binding.outside
                        ? "Not a link on this site, so the typed value shows."
                        : "Not a usable URL, so the typed value shows.",
                    )}
                  </>
                ) : value === undefined ? (
                  <>{editorText("No value here, so the typed value shows.")}</>
                ) : (
                  <>
                    {editorText("Live:")} <b>{value}</b>
                  </>
                )}
              </p>
            )}
            {binding && offSiteOption && (
              <div className="emvb-bind-outside" data-emvb-bind-outside="">
                <label>
                  <input
                    type="checkbox"
                    checked={binding.outside === true}
                    onChange={(event) => {
                      const { outside: _old, ...rest } = binding;
                      const next = event.target.checked ? { ...rest, outside: true } : rest;
                      onChange(withBinding(node, field.key, next));
                    }}
                  />
                  {editorText("Allow outside sites for {label}", {
                    label: editorText(field.label),
                  })}
                </label>
                {binding.outside ? (
                  <p className="emvb-bind-warning" role="note">
                    {editorText(
                      "Phishing risk: anyone can share a link to this page that sends visitors to any site or shows any image under your address. Only allow this if you trust where those links come from.",
                    )}
                  </p>
                ) : (
                  <p className="emvb-helper">
                    {editorText(
                      "Only links and images on this site are used. Others show the typed value.",
                    )}
                  </p>
                )}
              </div>
            )}
          </div>
        );
      })}
      {Object.values(node.bind ?? {}).some((b) => b.source === "param") && <PreviewQuery />}
    </section>
  );
}

function BindKeyInput({
  fieldLabel,
  binding,
  listId,
  options,
  onCommit,
}: {
  fieldLabel: string;
  binding: Binding;
  listId: string;
  options: string[];
  onCommit: (key: string) => void;
}) {
  const [draft, setDraft] = React.useState(binding.key);
  React.useEffect(() => setDraft(binding.key), [binding.key]);
  const valid = KEY.test(draft);
  const commit = () => {
    if (valid && draft !== binding.key) onCommit(draft);
    if (!valid) setDraft(binding.key);
  };
  return (
    <>
      <input
        className="emvb-native-input"
        aria-label={editorText(
          binding.source === "param" ? "{label} parameter name" : "{label} field name",
          { label: fieldLabel },
        )}
        aria-invalid={valid ? undefined : true}
        list={options.length > 0 ? listId : undefined}
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (isCommitEnter(event)) commit();
        }}
      />
      {options.length > 0 && (
        <datalist id={listId}>
          {options.map((option) => (
            <option key={option} value={option} />
          ))}
        </datalist>
      )}
    </>
  );
}

/** The URL parameters the canvas previews with; they never reach the published page. */
function PreviewQuery() {
  const live = useLiveData();
  return (
    <label className="emvb-bind-row" data-emvb-preview-query="">
      <span className="emvb-bind-label">{editorText("Preview URL parameters (editor only)")}</span>
      <input
        className="emvb-native-input"
        style={{ gridColumn: "1 / -1" }}
        placeholder={editorText("plan=pro&name=Ada")}
        value={live.query}
        onChange={(event) => live.setQuery(event.target.value)}
      />
    </label>
  );
}
