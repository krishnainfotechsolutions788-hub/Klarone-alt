import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  Alert,
  Badge,
  Button,
  Container,
  Heading,
  Input,
  Label,
  Table,
  Text,
} from "@medusajs/ui";
import { SpanCell, formatDateTime } from "../components/shell";
import { adminErrorMessage, adminFetch } from "../lib/client";

interface AuditRow {
  id: string;
  actor_user_id: string | null;
  actor_role: string | null;
  action: string;
  resource_type: string;
  resource_id: string;
  before_state: unknown;
  after_state: unknown;
  ip_hash: string | null;
  request_id: string | null;
  created_at: string;
}

interface AuditFilters {
  actor_user_id: string;
  action: string;
  resource_type: string;
  resource_id: string;
  from: string;
  to: string;
}

const EMPTY_FILTERS: AuditFilters = {
  actor_user_id: "",
  action: "",
  resource_type: "",
  resource_id: "",
  from: "",
  to: "",
};

const PAGE_SIZE = 25;

function toIstIso(dateValue: string, endOfDay: boolean): string | undefined {
  if (!dateValue) return undefined;
  const suffix = endOfDay ? "T23:59:59.999+05:30" : "T00:00:00.000+05:30";
  const parsed = new Date(`${dateValue}${suffix}`);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed.toISOString();
}

function PrettyJson({ value }: { value: unknown }) {
  if (value === null || value === undefined) {
    return <Text size="xsmall" className="text-ui-fg-subtle">-</Text>;
  }
  let display: string;
  try {
    display = typeof value === "string" ? value : JSON.stringify(value, null, 2);
  } catch {
    display = String(value);
  }
  return (
    <pre className="max-h-64 overflow-auto rounded-md bg-ui-bg-subtle p-3 txt-xsmall text-ui-fg-subtle">
      {display}
    </pre>
  );
}

function actionColor(action: string): "red" | "orange" | "green" | "blue" | "purple" | "grey" {
  if (action.startsWith("access.")) return "red";
  if (action.includes("deleted") || action.includes("revoked") || action.includes("cancel")) return "orange";
  if (action.startsWith("staff.") || action.startsWith("settings.")) return "purple";
  if (action.startsWith("ai.")) return "blue";
  if (action.includes("created") || action.includes("accepted") || action.includes("confirm")) return "green";
  return "grey";
}

export const AuditSection = () => {
  const [rows, setRows] = useState<AuditRow[]>([]);
  const [count, setCount] = useState(0);
  const [offset, setOffset] = useState(0);
  const [draftFilters, setDraftFilters] = useState<AuditFilters>(EMPTY_FILTERS);
  const [appliedFilters, setAppliedFilters] = useState<AuditFilters>(EMPTY_FILTERS);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const load = useCallback(
    async (nextOffset: number, filters: AuditFilters) => {
      setLoading(true);
      setError(null);
      try {
        const result = await adminFetch<{
          audit_log: AuditRow[];
          count: number;
          limit: number;
          offset: number;
        }>("/admin/audit-log", {
          query: {
            limit: PAGE_SIZE,
            offset: nextOffset,
            actor_user_id: filters.actor_user_id,
            action: filters.action,
            resource_type: filters.resource_type,
            resource_id: filters.resource_id,
            from: toIstIso(filters.from, false),
            to: toIstIso(filters.to, true),
          },
        });
        setRows(result.audit_log ?? []);
        setCount(Number(result.count) || 0);
      } catch (err) {
        setError(adminErrorMessage(err));
      } finally {
        setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    void load(0, EMPTY_FILTERS);
  }, [load]);

  const applyFilters = (event: FormEvent) => {
    event.preventDefault();
    setOffset(0);
    setAppliedFilters(draftFilters);
    setExpandedId(null);
    void load(0, draftFilters);
  };

  const clearFilters = () => {
    setDraftFilters(EMPTY_FILTERS);
    setAppliedFilters(EMPTY_FILTERS);
    setOffset(0);
    setExpandedId(null);
    void load(0, EMPTY_FILTERS);
  };

  const goPage = (nextOffset: number) => {
    setOffset(nextOffset);
    setExpandedId(null);
    void load(nextOffset, appliedFilters);
  };

  const firstShown = count === 0 ? 0 : offset + 1;
  const lastShown = Math.min(count, offset + rows.length);

  return (
    <div className="flex flex-col gap-y-4">
      <Container className="p-0">
        <div className="flex flex-col gap-y-1 border-b border-ui-border-base px-6 py-4">
          <Heading level="h2">Audit Log</Heading>
          <Text size="small" className="text-ui-fg-subtle">
            Append-only record of privileged mutations and denied access attempts.
          </Text>
        </div>
        <form className="flex flex-col gap-4 px-6 py-4" onSubmit={applyFilters}>
          <div className="grid gap-4 md:grid-cols-3">
            <div className="flex flex-col gap-y-2">
              <Label htmlFor="audit-actor" size="small" weight="plus">
                Actor user ID
              </Label>
              <Input
                id="audit-actor"
                data-testid="audit-filter-actor"
                value={draftFilters.actor_user_id}
                onChange={(event) =>
                  setDraftFilters((current) => ({ ...current, actor_user_id: event.target.value }))
                }
                placeholder="user_..."
              />
            </div>
            <div className="flex flex-col gap-y-2">
              <Label htmlFor="audit-action" size="small" weight="plus">
                Action
              </Label>
              <Input
                id="audit-action"
                data-testid="audit-filter-action"
                value={draftFilters.action}
                onChange={(event) =>
                  setDraftFilters((current) => ({ ...current, action: event.target.value }))
                }
                placeholder="staff.role_changed"
              />
            </div>
            <div className="flex flex-col gap-y-2">
              <Label htmlFor="audit-resource-type" size="small" weight="plus">
                Resource type
              </Label>
              <Input
                id="audit-resource-type"
                data-testid="audit-filter-resource-type"
                value={draftFilters.resource_type}
                onChange={(event) =>
                  setDraftFilters((current) => ({ ...current, resource_type: event.target.value }))
                }
                placeholder="staff_user"
              />
            </div>
            <div className="flex flex-col gap-y-2">
              <Label htmlFor="audit-resource-id" size="small" weight="plus">
                Resource ID
              </Label>
              <Input
                id="audit-resource-id"
                data-testid="audit-filter-resource-id"
                value={draftFilters.resource_id}
                onChange={(event) =>
                  setDraftFilters((current) => ({ ...current, resource_id: event.target.value }))
                }
                placeholder="user_..."
              />
            </div>
            <div className="flex flex-col gap-y-2">
              <Label htmlFor="audit-from" size="small" weight="plus">
                From (IST)
              </Label>
              <Input
                id="audit-from"
                data-testid="audit-filter-from"
                type="date"
                value={draftFilters.from}
                onChange={(event) =>
                  setDraftFilters((current) => ({ ...current, from: event.target.value }))
                }
              />
            </div>
            <div className="flex flex-col gap-y-2">
              <Label htmlFor="audit-to" size="small" weight="plus">
                To (IST)
              </Label>
              <Input
                id="audit-to"
                data-testid="audit-filter-to"
                type="date"
                value={draftFilters.to}
                onChange={(event) =>
                  setDraftFilters((current) => ({ ...current, to: event.target.value }))
                }
              />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" size="small" data-testid="audit-filter-apply">
              Apply filters
            </Button>
            <Button type="button" size="small" variant="secondary" onClick={clearFilters}>
              Clear
            </Button>
            <Button
              type="button"
              size="small"
              variant="transparent"
              onClick={() => void load(offset, appliedFilters)}
              data-testid="audit-refresh"
            >
              Refresh
            </Button>
          </div>
        </form>
      </Container>

      {error ? (
        <Alert variant="error">
          <div className="flex items-center justify-between gap-3">
            <span>{error}</span>
            <Button size="small" variant="secondary" onClick={() => void load(offset, appliedFilters)}>
              Retry
            </Button>
          </div>
        </Alert>
      ) : null}

      <Container className="p-0">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ui-border-base px-6 py-3">
          <Text size="small" className="text-ui-fg-subtle" data-testid="audit-summary">
            {loading
              ? "Loading audit entries..."
              : `Showing ${firstShown}-${lastShown} of ${count} entries`}
          </Text>
          <div className="flex items-center gap-2">
            <Button
              size="small"
              variant="secondary"
              disabled={offset === 0 || loading}
              onClick={() => goPage(Math.max(0, offset - PAGE_SIZE))}
              data-testid="audit-prev"
            >
              Previous
            </Button>
            <Button
              size="small"
              variant="secondary"
              disabled={offset + PAGE_SIZE >= count || loading}
              onClick={() => goPage(offset + PAGE_SIZE)}
              data-testid="audit-next"
            >
              Next
            </Button>
          </div>
        </div>
        <div className="overflow-x-auto">
          <Table data-testid="audit-table">
            <Table.Header>
              <Table.Row>
                <Table.HeaderCell>When (IST)</Table.HeaderCell>
                <Table.HeaderCell>Actor</Table.HeaderCell>
                <Table.HeaderCell>Action</Table.HeaderCell>
                <Table.HeaderCell>Resource</Table.HeaderCell>
                <Table.HeaderCell>Request</Table.HeaderCell>
                <Table.HeaderCell className="text-right">Details</Table.HeaderCell>
              </Table.Row>
            </Table.Header>
            <Table.Body>
              {rows.length === 0 ? (
                <Table.Row>
                  <SpanCell colSpan={6} className="py-6 text-center txt-small text-ui-fg-subtle">
                    {loading ? "Loading..." : "No audit entries match these filters."}
                  </SpanCell>
                </Table.Row>
              ) : (
                rows.map((row) => {
                  const expanded = expandedId === row.id;
                  return (
                    <FragmentRow
                      key={row.id}
                      row={row}
                      expanded={expanded}
                      onToggle={() => setExpandedId(expanded ? null : row.id)}
                    />
                  );
                })
              )}
            </Table.Body>
          </Table>
        </div>
      </Container>
    </div>
  );
};

const FragmentRow = ({
  row,
  expanded,
  onToggle,
}: {
  row: AuditRow;
  expanded: boolean;
  onToggle: () => void;
}) => {
  return (
    <>
      <Table.Row data-testid="audit-row">
        <Table.Cell>
          <Text size="small">{formatDateTime(row.created_at)}</Text>
        </Table.Cell>
        <Table.Cell>
          <div className="flex flex-col">
            <Text size="small" weight="plus">
              {row.actor_role ?? "unknown"}
            </Text>
            <Text size="xsmall" className="text-ui-fg-subtle">
              {row.actor_user_id ?? "-"}
            </Text>
          </div>
        </Table.Cell>
        <Table.Cell>
          <Badge size="small" color={actionColor(row.action)} data-testid="audit-action-badge">
            {row.action}
          </Badge>
        </Table.Cell>
        <Table.Cell>
          <div className="flex flex-col">
            <Text size="small">{row.resource_type}</Text>
            <Text size="xsmall" className="text-ui-fg-subtle">
              {row.resource_id}
            </Text>
          </div>
        </Table.Cell>
        <Table.Cell>
          <Text size="xsmall" className="text-ui-fg-subtle">
            {row.request_id ?? "-"}
          </Text>
        </Table.Cell>
        <Table.Cell className="text-right">
          <Button
            size="small"
            variant="transparent"
            onClick={onToggle}
            data-testid="audit-row-toggle"
          >
            {expanded ? "Hide" : "View"}
          </Button>
        </Table.Cell>
      </Table.Row>
      {expanded ? (
        <Table.Row>
          <SpanCell colSpan={6}>
            <div className="grid gap-4 py-2 md:grid-cols-2">
              <div className="flex flex-col gap-y-2">
                <Text size="small" weight="plus">
                  Before
                </Text>
                <PrettyJson value={row.before_state} />
              </div>
              <div className="flex flex-col gap-y-2">
                <Text size="small" weight="plus">
                  After
                </Text>
                <PrettyJson value={row.after_state} />
              </div>
              <div className="flex flex-col gap-y-1 md:col-span-2">
                <Text size="xsmall" className="text-ui-fg-subtle">
                  Audit ID: {row.id} · IP hash: {row.ip_hash ?? "-"} · Request: {row.request_id ?? "-"}
                </Text>
              </div>
            </div>
          </SpanCell>
        </Table.Row>
      ) : null}
    </>
  );
};
