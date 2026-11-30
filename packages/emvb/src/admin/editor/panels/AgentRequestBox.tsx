import { editorText } from "../editor-language.ts";
import { Badge, Button } from "@cloudflare/kumo";
import { PaperPlaneRightIcon } from "@phosphor-icons/react";
import * as React from "react";
import { MAX_REQUEST_PROMPT } from "../../../core/limits.ts";
import { FIELD } from "../../ui.ts";
import type { CoDesign } from "../useCoDesign.ts";

/** How long since an agent last checked before the panel stops calling it connected. */
const CONNECTED_MS = 2 * 60_000;

const ago = (iso: string, now: number) => {
  const seconds = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
  if (seconds < 60) return editorText("just now");
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return editorText("{minutes} min ago", { minutes });
  const hours = Math.round(minutes / 60);
  return hours < 48 ? editorText("{hours} h ago", { hours }) : editorText("days ago");
};

/**
 * W-931 prompt relay (D-063): the person asks their own agent from the editor. The request waits
 * until an agent reads it with get_requests and answers with a proposal reviewed below. The status
 * says when an agent last checked, so "nobody is listening" is visible before anyone waits.
 */
export function AgentRequestBox({ co, now = Date.now() }: { co: CoDesign; now?: number }) {
  const [prompt, setPrompt] = React.useState("");
  const [sending, setSending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const { requests, agentSeenAt } = co.proposals;
  const connected = agentSeenAt !== null && now - Date.parse(agentSeenAt) < CONNECTED_MS;
  const shown = requests.slice(0, 5);
  const send = async (event: React.FormEvent) => {
    event.preventDefault();
    if (sending) return;
    setSending(true);
    const failed = await co.ask(prompt);
    setSending(false);
    setError(failed);
    if (!failed) setPrompt("");
  };
  return (
    <section
      className="emvb-codesign-ask"
      aria-label={editorText("Ask your agent")}
      data-emvb-agent-ask=""
    >
      <form onSubmit={send} className="emvb-codesign-ask-form">
        <label htmlFor="emvb-agent-prompt" className="emvb-codesign-group-title">
          {editorText("Ask your agent")}
        </label>
        <textarea
          id="emvb-agent-prompt"
          dir="auto"
          className={`${FIELD} emvb-textarea`}
          rows={3}
          maxLength={MAX_REQUEST_PROMPT}
          value={prompt}
          placeholder={editorText("For example: tighten the hero copy and add a pricing section")}
          aria-invalid={error ? true : undefined}
          aria-describedby="emvb-agent-prompt-status"
          readOnly={sending}
          onChange={(e) => setPrompt(e.target.value)}
        />
        <div className="emvb-codesign-actions">
          <Button
            type="submit"
            size="sm"
            variant="primary"
            disabled={!prompt.trim()}
            aria-busy={sending || undefined}
            icon={<PaperPlaneRightIcon aria-hidden="true" />}
            data-emvb-agent-send=""
          >
            {editorText("Send to agent")}
          </Button>
        </div>
        <p
          id="emvb-agent-prompt-status"
          className="emvb-helper"
          role={error ? "alert" : undefined}
          data-emvb-agent-connection={connected ? "connected" : "idle"}
        >
          {error ??
            (agentSeenAt === null
              ? editorText(
                  "No agent has checked for requests yet. An admin sets one up in Pages VisualBuilder → AI agents; it answers with a proposal you review here.",
                )
              : connected
                ? editorText("An agent is connected (checked {ago}).", {
                    ago: ago(agentSeenAt, now),
                  })
                : editorText(
                    "An agent last checked {ago}. It may not see new requests until it checks again.",
                    { ago: ago(agentSeenAt, now) },
                  ))}
        </p>
      </form>
      {shown.length > 0 && (
        <ul className="emvb-codesign-ops" aria-label={editorText("Your requests")}>
          {shown.map((r) => (
            <li key={r.id} className="emvb-codesign-op" data-emvb-agent-request={r.status}>
              <span className="emvb-codesign-op-text">{r.prompt}</span>
              <span className="emvb-codesign-op-actions">
                {r.status === "answered" ? (
                  <Badge variant="blue">{editorText("Answered")}</Badge>
                ) : (
                  <>
                    <Badge variant="neutral">{editorText("Waiting")}</Badge>
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label={editorText("Cancel request: {prompt}", {
                        prompt: r.prompt.slice(0, 60),
                      })}
                      data-emvb-agent-cancel=""
                      onClick={() => void co.cancel(r.id)}
                    >
                      {editorText("Cancel")}
                    </Button>
                  </>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
