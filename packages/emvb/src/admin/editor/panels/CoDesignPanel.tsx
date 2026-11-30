import { editorLocale, editorMessage, editorText } from "../editor-language.ts";
import { Banner, Button, Empty } from "@cloudflare/kumo";
import {
  CheckIcon,
  EyeIcon,
  EyeSlashIcon,
  RobotIcon,
  WarningCircleIcon,
  XIcon,
} from "@phosphor-icons/react";
import type { Layout } from "../../../core/index.ts";
import type { PendingProposal } from "../../proposals-api.ts";
import { describeOp, groupOf, GROUP_LABELS, GROUP_ORDER, type Op } from "../co-design.ts";
import type { CoDesign } from "../useCoDesign.ts";
import { AgentRequestBox } from "./AgentRequestBox.tsx";

const when = (iso: string) => {
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? ""
    : date.toLocaleTimeString(editorLocale(), { hour: "numeric", minute: "2-digit" });
};

/**
 * W-930 co-design review (D-064, D-067): agent proposals for this page, each change listed by group
 * with its own Accept and Reject. Agent text is shown as quoted content, never as instructions.
 */
export function CoDesignPanel({ co, layout }: { co: CoDesign; layout: Layout | null }) {
  const { items, ready, failed } = co.proposals;
  return (
    <div className="emvb-codesign" data-emvb-codesign="">
      <AgentRequestBox co={co} />
      <p
        className="emvb-helper emvb-codesign-status"
        aria-live="polite"
        data-emvb-codesign-status=""
      >
        <RobotIcon size={14} aria-hidden="true" />
        {failed
          ? editorText("Can't reach the site to check for agent proposals. Retrying.")
          : !ready
            ? editorText("Checking for agent proposals…")
            : items.length === 0
              ? editorText("No agent proposals for this page.")
              : editorText(
                  items.length === 1
                    ? "{count} proposal waiting for review."
                    : "{count} proposals waiting for review.",
                  { count: items.length },
                )}
        {co.unsaved > 0 &&
          ` ${editorText("{count} accepted, not saved yet.", { count: co.unsaved })}`}
      </p>
      {co.error && (
        <Banner
          role="alert"
          variant="error"
          icon={<WarningCircleIcon aria-hidden="true" />}
          title={editorText("Couldn't accept that change")}
          description={editorMessage(co.error)}
          data-emvb-codesign-error=""
        />
      )}
      {ready && items.length === 0 && (
        <div className="emvb-site-empty-card" data-emvb-codesign-empty="">
          <Empty
            size="sm"
            icon={<RobotIcon size={24} aria-hidden="true" />}
            title={editorText("Nothing to review")}
            description={editorText(
              "When your agent answers a request, or proposes changes on its own, they show here for you to accept or reject one by one. Nothing changes until you do.",
            )}
          />
        </div>
      )}
      {items.map((p) => (
        <ProposalCard key={p.id} p={p} co={co} layout={layout} />
      ))}
    </div>
  );
}

function ProposalCard({
  p,
  co,
  layout,
}: {
  p: PendingProposal;
  co: CoDesign;
  layout: Layout | null;
}) {
  const pending = co.pending(p);
  const previewing = co.previewId === p.id;
  const decided = co.decisions[p.id] ?? {};
  if (pending.length === 0) return null;
  return (
    <section
      className="emvb-codesign-card"
      aria-label={editorText("Agent proposal from {time}", { time: when(p.createdAt) })}
      data-emvb-proposal={p.id}
    >
      <header className="emvb-codesign-head">
        <strong>
          {editorText("Proposal")} · {when(p.createdAt)}
        </strong>
        <Button
          size="sm"
          variant="ghost"
          aria-pressed={previewing}
          data-emvb-proposal-preview=""
          icon={previewing ? <EyeSlashIcon aria-hidden="true" /> : <EyeIcon aria-hidden="true" />}
          onClick={() => co.setPreviewId(previewing ? null : p.id)}
        >
          {editorText(previewing ? "Hide preview" : "Preview")}
        </Button>
      </header>
      {GROUP_ORDER.map((group) => {
        const ops = pending.filter((i) => groupOf(p.proposal.ops[i] as Op) === group);
        if (ops.length === 0) return null;
        return (
          <div key={group} className="emvb-codesign-group" data-emvb-proposal-group={group}>
            <h4 className="emvb-codesign-group-title">{editorText(GROUP_LABELS[group])}</h4>
            <ul className="emvb-codesign-ops">
              {ops.map((i) => {
                const text = editorMessage(describeOp(p.proposal.ops[i] as Op, layout));
                return (
                  <li key={i} className="emvb-codesign-op" data-emvb-proposal-op={i}>
                    <span className="emvb-codesign-op-text">{text}</span>
                    <span className="emvb-codesign-op-actions">
                      <Button
                        size="sm"
                        variant="ghost"
                        shape="square"
                        aria-label={editorText("Accept: {change}", { change: text })}
                        title={editorText("Accept")}
                        data-emvb-op-accept=""
                        icon={<CheckIcon aria-hidden="true" />}
                        onClick={() => co.accept(p, [i])}
                      />
                      <Button
                        size="sm"
                        variant="ghost"
                        shape="square"
                        aria-label={editorText("Reject: {change}", { change: text })}
                        title={editorText("Reject")}
                        data-emvb-op-reject=""
                        icon={<XIcon aria-hidden="true" />}
                        onClick={() => co.reject(p, [i])}
                      />
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
      <footer className="emvb-codesign-actions">
        <Button
          size="sm"
          variant="primary"
          data-emvb-accept-all=""
          onClick={() => co.accept(p, pending)}
        >
          {editorText("Accept all ({count})", { count: pending.length })}
        </Button>
        <Button
          size="sm"
          variant="secondary"
          data-emvb-reject-all=""
          onClick={() => co.reject(p, pending)}
        >
          {editorText("Reject all")}
        </Button>
        {Object.keys(decided).length > 0 && (
          <span className="emvb-helper">
            {editorText("{count} decided", { count: Object.keys(decided).length })}
          </span>
        )}
      </footer>
    </section>
  );
}
