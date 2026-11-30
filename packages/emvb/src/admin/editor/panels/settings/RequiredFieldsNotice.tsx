import { Banner } from "@cloudflare/kumo";
import { WarningIcon } from "@phosphor-icons/react";
import * as React from "react";
import { editorMessage, editorText } from "../../editor-language.ts";
import type { Fetcher } from "../../../api.ts";
import { loadFormFields, type DefinitionField } from "../../../forms-api.ts";
import {
  impossibleRangeFields,
  mismatchedControls,
  requiredFieldIssues,
  requiredFieldIssueText,
  type LayoutNode,
  type RequiredFieldIssue,
} from "../../../../core/index.ts";

/** The panel's short line for one issue; the full sentence is its tooltip and the MCP text. */
function shortReason(issue: RequiredFieldIssue): string {
  if (issue.kind === "missing")
    return editorText("has no field on this form ({field}).", { field: issue.field });
  if (issue.kind === "hidden") {
    return issue.devices.length === 3
      ? editorText("is hidden on every device.")
      : editorText("is hidden on {devices}.", {
          devices: issue.devices.map((device) => editorText(device)).join(` ${editorText("and")} `),
        });
  }
  return editorText("is shown only to some visitors: {who}.", { who: editorMessage(issue.who) });
}

/**
 * W-511: on a Form, the required fields visitors can't fill: missing from the form, or hidden on
 * a device. Either way the form can't be sent there, and the visitor sees no reason why.
 */
export function RequiredFieldsNotice({ node, fetcher }: { node: LayoutNode; fetcher: Fetcher }) {
  const formId = String((node.props as { formId?: unknown }).formId ?? "").trim();
  const [fields, setFields] = React.useState<DefinitionField[] | null>(null);
  React.useEffect(() => {
    let cancelled = false;
    setFields(null);
    if (!formId) return undefined;
    void loadFormFields(fetcher, formId).then((next) => {
      if (!cancelled) setFields(next);
    });
    return () => {
      cancelled = true;
    };
  }, [fetcher, formId]);
  const issues = fields ? requiredFieldIssues(node, fields) : [];
  const ranges = fields ? impossibleRangeFields(fields) : [];
  const kinds = fields ? mismatchedControls(node, fields) : [];
  if (issues.length === 0 && ranges.length === 0 && kinds.length === 0) return null;
  // W-579: a free-text or checkbox control on a field with a list of options sends a value the
  // forms plugin refuses, so the form fails with "has an invalid selection".
  const kindBanner =
    kinds.length > 0 ? (
      <Banner
        variant="alert"
        icon={<WarningIcon aria-hidden="true" />}
        title={
          kinds.length === 1
            ? editorText("A field needs a choice element")
            : editorText("{count} fields need a choice element", { count: kinds.length })
        }
        description={
          <ul className="emvb-required-notice__list">
            {kinds.map((kind) => (
              <li key={kind.nodeId} data-emvb-kind-issue={kind.fieldType}>
                <strong>{kind.label}</strong>{" "}
                {editorText(
                  "only accepts one of its options in Forms, so typed or ticked answers are refused. Use a Select or Radio element for it.",
                )}
              </li>
            ))}
          </ul>
        }
      />
    ) : null;
  const rangeBanner =
    ranges.length > 0 ? (
      <Banner
        variant="alert"
        icon={<WarningIcon aria-hidden="true" />}
        title={
          ranges.length === 1
            ? editorText("A field's limits can't be met")
            : editorText("{count} fields' limits can't be met", { count: ranges.length })
        }
        description={
          <ul className="emvb-required-notice__list">
            {ranges.map((range) => (
              <li key={range.name} data-emvb-range-issue={range.kind}>
                <strong>{range.label}</strong>{" "}
                {editorText(
                  range.kind === "length"
                    ? "has a minimum length above its maximum length, so no answer is accepted. Fix the limits in Forms."
                    : range.kind === "both"
                      ? "has a minimum length above its maximum length and a minimum value above its maximum, so no answer is accepted. Fix the limits in Forms."
                      : "has a minimum value above its maximum, so no answer is accepted. Fix the limits in Forms.",
                )}
              </li>
            ))}
          </ul>
        }
      />
    ) : null;
  if (issues.length === 0) {
    return (
      <div className="emvb-required-notice" data-emvb-range-fields="">
        {kindBanner}
        {rangeBanner}
      </div>
    );
  }
  const title =
    issues.length === 1
      ? editorText("A required field can't be filled in")
      : editorText("{count} required fields can't be filled in", { count: issues.length });
  return (
    <div className="emvb-required-notice" data-emvb-required-fields="">
      {kindBanner}
      {rangeBanner}
      <Banner
        variant="alert"
        icon={<WarningIcon aria-hidden="true" />}
        title={title}
        description={
          <>
            <ul className="emvb-required-notice__list">
              {issues.map((issue) => (
                <li
                  key={`${issue.kind}:${issue.field}`}
                  data-emvb-required-issue={issue.kind}
                  title={editorMessage(requiredFieldIssueText(issue))}
                >
                  <strong>{issue.label}</strong> {shortReason(issue)}
                </li>
              ))}
            </ul>
            <span className="emvb-required-notice__hint">
              {editorText(
                "Visitors who can't fill a required field can't send the form. Show the field to everyone, or make it optional in Forms.",
              )}
            </span>
          </>
        }
      />
    </div>
  );
}
