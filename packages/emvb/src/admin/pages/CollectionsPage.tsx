import { editorMessage, editorText } from "../editor/editor-language.ts";
import { Badge, Banner, Button, Empty, Loader, Table } from "@cloudflare/kumo";
import {
  CodeIcon,
  DatabaseIcon,
  LockKeyIcon,
  PlusIcon,
  WarningCircleIcon,
} from "@phosphor-icons/react";
import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import { useRole } from "../access/role.ts";
import { defaultFetcher, type Fetcher } from "../api.ts";
import {
  addCanvasField,
  canvasCollectionsSnippet,
  loadHostCollections,
  type HostCollectionRow,
} from "../setup/host-collections.ts";
import { BUTTON, UI_CSS } from "../ui.ts";
import { CopySnippet, SCROLLABLE, SectionHead } from "./AgentsPage.tsx";
import { ListError, ListLoading, slotted } from "./list-kit.tsx";

const ADMIN_ROLE = 50;

const PAGE_CSS = `
.emvb-collections-table td:last-child, .emvb-collections-table th:last-child { text-align: end; }
.emvb-collections-slug { display: block; font-size: 12px; color: var(--text-color-kumo-subtle); font-family: var(--font-mono); }
`;

function shell(body: ReactNode, status = "ready") {
  return (
    <div className="emvb-pages emvb-agents" data-emvb-collections={status}>
      <style data-emvb-ui="">{UI_CSS}</style>
      <style>{PAGE_CSS}</style>
      <div className="emvb-agents-header">
        <div>
          <h1 className="emvb-page-title">{editorText("Host collections")}</h1>
          <p>
            {editorText(
              "Let entries in your own collections hold an EmVB layout, edited with Edit with EmVB.",
            )}
          </p>
        </div>
      </div>
      {body}
    </div>
  );
}

function FieldBadge({ row }: { row: HostCollectionRow }) {
  if (row.field === "ready")
    return (
      <Badge variant="blue">{editorText("Has {field}", { field: row.fieldSlug ?? "" })}</Badge>
    );
  if (row.field === "taken")
    return <Badge variant="neutral">{editorText('"canvas" is another field')}</Badge>;
  return <Badge variant="neutral">{editorText("No canvas field")}</Badge>;
}

/**
 * Host collections (`/collections`, W-913): which collections can hold an EmVB layout, a button
 * that adds the `emvb:canvas` field through EmDash's schema API, and the `canvasCollections`
 * snippet. That option lives in astro.config and is read at start-up, so setup can't change it.
 */
export function CollectionsPage({ fetcher = defaultFetcher }: { fetcher?: Fetcher }) {
  const role = useRole(fetcher);
  const isAdmin = role.state === "ready" && role.role >= ADMIN_ROLE;
  const [state, setState] = useState<Awaited<ReturnType<typeof loadHostCollections>> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [adding, setAdding] = useState<string | null>(null);
  const [addError, setAddError] = useState<string | null>(null);

  useEffect(() => {
    if (!isAdmin) return;
    let cancelled = false;
    loadHostCollections(fetcher)
      .then((next) => !cancelled && setState(next))
      .catch((e: unknown) => !cancelled && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      cancelled = true;
    };
  }, [fetcher, isAdmin, attempt]);

  if (role.state === "loading")
    return shell(<ListLoading label={editorText("Loading collections…")} />, "loading");
  if (!isAdmin) {
    return (
      <section data-emvb-access="denied">
        <Empty
          icon={<LockKeyIcon aria-hidden="true" />}
          title={editorText("Only administrators can set up host collections")}
          description={editorText("Ask an administrator to add the canvas field.")}
        />
      </section>
    );
  }
  if (error) {
    return shell(
      <ListError
        title={editorText("Couldn't load the collections")}
        message={editorMessage(error)}
        onRetry={() => {
          setError(null);
          setAttempt((n) => n + 1);
        }}
      />,
      "error",
    );
  }
  if (!state) return shell(<ListLoading label={editorText("Loading collections…")} />, "loading");

  const add = async (slug: string) => {
    setAdding(slug);
    setAddError(null);
    try {
      await addCanvasField(fetcher, slug);
      setState(await loadHostCollections(fetcher));
    } catch (e) {
      setAddError(e instanceof Error ? e.message : String(e));
    } finally {
      setAdding(null);
    }
  };
  const snippet = canvasCollectionsSnippet(state.rows, state.canvasStyles);
  const unlisted = state.rows.filter((r) => r.field === "ready" && !r.listed);

  return shell(
    <>
      {addError && (
        <Banner variant="error" icon={<WarningCircleIcon aria-hidden="true" />}>
          {editorText("The field wasn't added: {reason}", { reason: editorMessage(addError) })}
        </Banner>
      )}
      <section className="emvb-surface-card emvb-agents-section" aria-labelledby="emvb-hc-list">
        <SectionHead id="emvb-hc-list" icon={DatabaseIcon} title={editorText("Collections")}>
          {editorText(
            "Adding the field changes the collection's schema; existing entries keep their content and show it until a layout is added.",
          )}
        </SectionHead>
        {state.rows.length === 0 ? (
          <p>{editorText("This site has no collections of its own yet.")}</p>
        ) : (
          // W-921: on phones the table scrolls inside the card, not the whole admin page.
          <div className="emvb-agents-table" {...SCROLLABLE} aria-label={editorText("Collections")}>
            <Table className="emvb-collections-table">
              <Table.Header>
                <Table.Row>
                  <Table.Head>{editorText("Collection")}</Table.Head>
                  <Table.Head>{editorText("Field")}</Table.Head>
                  <Table.Head>{editorText("In canvasCollections")}</Table.Head>
                  <Table.Head>
                    <span className="sr-only">{editorText("Action")}</span>
                  </Table.Head>
                </Table.Row>
              </Table.Header>
              <Table.Body>
                {state.rows.map((row) => (
                  <Table.Row key={row.slug} data-emvb-collection={row.slug}>
                    <Table.Cell>
                      {row.label}
                      <span className="emvb-collections-slug">{row.slug}</span>
                    </Table.Cell>
                    <Table.Cell>
                      <FieldBadge row={row} />
                    </Table.Cell>
                    <Table.Cell>{editorText(row.listed ? "Yes" : "Not yet")}</Table.Cell>
                    <Table.Cell>
                      {row.field === "missing" && (
                        <Button
                          size="sm"
                          variant="secondary"
                          className={BUTTON}
                          icon={
                            adding === row.slug ? (
                              <Loader size={14} />
                            ) : (
                              <PlusIcon aria-hidden="true" />
                            )
                          }
                          disabled={adding !== null}
                          aria-label={editorText("Add canvas field to {collection}", {
                            collection: row.label,
                          })}
                          onClick={() => void add(row.slug)}
                        >
                          {editorText("Add canvas field")}
                        </Button>
                      )}
                    </Table.Cell>
                  </Table.Row>
                ))}
              </Table.Body>
            </Table>
          </div>
        )}
      </section>
      <section className="emvb-surface-card emvb-agents-section" aria-labelledby="emvb-hc-config">
        <SectionHead id="emvb-hc-config" icon={CodeIcon} title={editorText("Site config")}>
          {slotted(
            editorText(
              "{option} is an option of {fn} in astro.config, read when the site starts, so EmVB can't set it from here. Paste this, then restart or redeploy the site.",
            ),
            { option: <code>canvasCollections</code>, fn: <code>emvb()</code> },
          )}
        </SectionHead>
        {unlisted.length > 0 && (
          <Banner variant="default" data-emvb-unlisted="">
            {editorText(
              unlisted.length === 1
                ? "{names} has the field but isn't listed yet: layouts there aren't checked on save or rendered until the site config lists it."
                : "{names} have the field but aren't listed yet: layouts there aren't checked on save or rendered until the site config lists them.",
              { names: unlisted.map((r) => r.label).join(", ") },
            )}
          </Banner>
        )}
        <div className="emvb-agents-snippet">
          <div className="emvb-agents-snippet-head">
            <h3>astro.config.mjs</h3>
            <CopySnippet text={snippet} name={editorText("canvasCollections config")} />
          </div>
          <pre
            data-emvb-snippet="canvas-collections"
            {...SCROLLABLE}
            aria-label={editorText("Site config")}
          >
            {snippet}
          </pre>
        </div>
      </section>
    </>,
  );
}
