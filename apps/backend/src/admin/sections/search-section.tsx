import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  Alert,
  Badge,
  Button,
  Container,
  Heading,
  Input,
  Label,
  Select,
  Table,
  Text,
  toast,
} from "@medusajs/ui";
import { SpanCell, formatDateTime, hasPermission, type AccessMe } from "../components/shell";
import { adminErrorMessage, adminFetch } from "../lib/client";

interface SearchSummaryRow {
  query: string;
  searches: number;
  avg_results?: number;
  clicks?: number;
  last_seen?: string;
}

interface SearchInsights {
  period: { days: number; from: string; to: string };
  overview: {
    total_searches: number;
    zero_result_searches: number;
    zero_result_rate: number;
    unique_queries: number;
  };
  top_searches: SearchSummaryRow[];
  zero_result_searches: SearchSummaryRow[];
  low_click_searches: SearchSummaryRow[];
}

interface SynonymRow {
  id: string;
  term: string;
  synonyms: string[];
  is_active: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

function randomKey(prefix: string): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

const SearchTable = ({
  title,
  rows,
  emptyLabel,
  columns,
}: {
  title: string;
  rows: SearchSummaryRow[];
  emptyLabel: string;
  columns: "top" | "zero" | "low";
}) => {
  return (
    <Container className="p-0">
      <div className="border-b border-ui-border-base px-6 py-4">
        <Heading level="h3">{title}</Heading>
      </div>
      <div className="overflow-x-auto">
        <Table>
          <Table.Header>
            <Table.Row>
              <Table.HeaderCell>Query</Table.HeaderCell>
              <Table.HeaderCell>Searches</Table.HeaderCell>
              {columns === "top" ? <Table.HeaderCell>Avg results</Table.HeaderCell> : null}
              {columns === "low" ? <Table.HeaderCell>Clicks</Table.HeaderCell> : null}
              <Table.HeaderCell>Last seen</Table.HeaderCell>
            </Table.Row>
          </Table.Header>
          <Table.Body>
            {rows.length === 0 ? (
              <Table.Row>
                <SpanCell
                  colSpan={columns === "top" || columns === "low" ? 4 : 3}
                  className="py-6 text-center txt-small text-ui-fg-subtle"
                >
                  {emptyLabel}
                </SpanCell>
              </Table.Row>
            ) : (
              rows.map((row) => (
                <Table.Row key={row.query}>
                  <Table.Cell>
                    <Text size="small" weight="plus">
                      {row.query}
                    </Text>
                  </Table.Cell>
                  <Table.Cell>{row.searches}</Table.Cell>
                  {columns === "top" ? <Table.Cell>{row.avg_results ?? 0}</Table.Cell> : null}
                  {columns === "low" ? <Table.Cell>{row.clicks ?? 0}</Table.Cell> : null}
                  <Table.Cell>
                    <Text size="xsmall" className="text-ui-fg-subtle">
                      {formatDateTime(row.last_seen)}
                    </Text>
                  </Table.Cell>
                </Table.Row>
              ))
            )}
          </Table.Body>
        </Table>
      </div>
    </Container>
  );
};

export const SearchSection = ({ me }: { me: AccessMe }) => {
  const canManage = hasPermission(me, "search.synonyms.manage");
  const canReindex = hasPermission(me, "search.reindex");
  const [period, setPeriod] = useState("30");
  const [insights, setInsights] = useState<SearchInsights | null>(null);
  const [synonyms, setSynonyms] = useState<SynonymRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [term, setTerm] = useState("");
  const [synonymText, setSynonymText] = useState("");
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [reindexing, setReindexing] = useState(false);

  const load = useCallback(async (nextPeriod: string) => {
    setLoading(true);
    setError(null);
    try {
      const [insightResult, synonymResult] = await Promise.all([
        adminFetch<SearchInsights>("/admin/search/insights", {
          query: { period: nextPeriod },
        }),
        adminFetch<{ synonyms: SynonymRow[] }>("/admin/search/synonyms"),
      ]);
      setInsights(insightResult);
      setSynonyms(synonymResult.synonyms ?? []);
    } catch (err) {
      setError(adminErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load("30");
  }, [load]);

  const changePeriod = (next: string) => {
    setPeriod(next);
    void load(next);
  };

  const createSynonym = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    const cleanedTerm = term.trim();
    if (!cleanedTerm) {
      toast.error("Enter a search term.");
      return;
    }
    const list = synonymText
      .split(",")
      .map((entry) => entry.trim())
      .filter(Boolean);
    if (list.length === 0) {
      toast.error("Enter at least one synonym, separated by commas.");
      return;
    }
    setSaving(true);
    try {
      await adminFetch("/admin/search/synonyms", {
        method: "POST",
        body: { term: cleanedTerm, synonyms: list, is_active: true },
        headers: { "Idempotency-Key": randomKey("synonym") },
      });
      setTerm("");
      setSynonymText("");
      toast.success("Synonym added");
      await load(period);
    } catch (err) {
      toast.error(adminErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const deleteSynonym = async (synonym: SynonymRow) => {
    setBusyId(synonym.id);
    try {
      await adminFetch(`/admin/search/synonyms/${synonym.id}`, {
        method: "DELETE",
        headers: { "Idempotency-Key": randomKey("synonym-delete") },
      });
      toast.success(`Removed "${synonym.term}"`);
      await load(period);
    } catch (err) {
      toast.error(adminErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const reindexStale = async () => {
    setReindexing(true);
    try {
      const result = await adminFetch<{ total: number; indexed: number; failed: number }>(
        "/admin/search/reindex",
        {
          method: "POST",
          body: { scope: "stale" },
          headers: { "Idempotency-Key": randomKey("reindex") },
        }
      );
      toast.success(`Reindexed ${result.indexed}/${result.total} stale products`);
    } catch (err) {
      toast.error(adminErrorMessage(err));
    } finally {
      setReindexing(false);
    }
  };

  const overview = insights?.overview;

  return (
    <div className="flex flex-col gap-y-4">
      <Container className="p-0">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ui-border-base px-6 py-4">
          <div className="flex flex-col gap-y-1">
            <Heading level="h2">Search Insights</Heading>
            <Text size="small" className="text-ui-fg-subtle">
              Anonymised search log analytics. No customer identifiers are shown.
            </Text>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <div className="flex flex-col gap-y-1">
              <Label size="xsmall" weight="plus">
                Period
              </Label>
              <Select value={period} onValueChange={changePeriod}>
                <Select.Trigger className="w-[140px]" data-testid="search-period">
                  <Select.Value />
                </Select.Trigger>
                <Select.Content>
                  <Select.Item value="7">Last 7 days</Select.Item>
                  <Select.Item value="30">Last 30 days</Select.Item>
                  <Select.Item value="90">Last 90 days</Select.Item>
                </Select.Content>
              </Select>
            </div>
            <Button size="small" variant="secondary" onClick={() => void load(period)}>
              Refresh
            </Button>
            {canReindex ? (
              <Button
                size="small"
                variant="secondary"
                isLoading={reindexing}
                disabled={reindexing}
                onClick={() => void reindexStale()}
                data-testid="search-reindex"
              >
                Reindex stale
              </Button>
            ) : null}
          </div>
        </div>
        {overview ? (
          <div className="grid gap-3 px-6 py-4 sm:grid-cols-3" data-testid="search-overview">
            <div className="rounded-md border border-ui-border-base px-4 py-3">
              <Text size="xsmall" className="text-ui-fg-subtle">
                Total searches
              </Text>
              <Text size="large" weight="plus">
                {overview.total_searches}
              </Text>
            </div>
            <div className="rounded-md border border-ui-border-base px-4 py-3">
              <Text size="xsmall" className="text-ui-fg-subtle">
                Unique queries
              </Text>
              <Text size="large" weight="plus">
                {overview.unique_queries}
              </Text>
            </div>
            <div className="rounded-md border border-ui-border-base px-4 py-3">
              <Text size="xsmall" className="text-ui-fg-subtle">
                Zero-result rate
              </Text>
              <Text size="large" weight="plus">
                {(overview.zero_result_rate * 100).toFixed(1)}%
              </Text>
              <Text size="xsmall" className="text-ui-fg-subtle">
                {overview.zero_result_searches} zero-result searches
              </Text>
            </div>
          </div>
        ) : null}
      </Container>

      {error ? (
        <Alert variant="error">
          <div className="flex items-center justify-between gap-3">
            <span>{error}</span>
            <Button size="small" variant="secondary" onClick={() => void load(period)}>
              Retry
            </Button>
          </div>
        </Alert>
      ) : null}

      {loading && !insights ? (
        <Container className="p-6">
          <Text size="small" className="text-ui-fg-subtle">
            Loading search insights...
          </Text>
        </Container>
      ) : null}

      {insights ? (
        <>
          <div className="grid gap-4 lg:grid-cols-2">
            <SearchTable
              title="Top searches"
              rows={insights.top_searches}
              emptyLabel="No searches in this period."
              columns="top"
            />
            <SearchTable
              title="Zero-result searches"
              rows={insights.zero_result_searches}
              emptyLabel="No zero-result searches. Nice."
              columns="zero"
            />
          </div>
          {insights.low_click_searches.length > 0 ? (
            <SearchTable
              title="Low-click searches"
              rows={insights.low_click_searches}
              emptyLabel="No low-click searches."
              columns="low"
            />
          ) : null}
        </>
      ) : null}

      <Container className="p-0">
        <div className="flex flex-col gap-y-1 border-b border-ui-border-base px-6 py-4">
          <Heading level="h2">Synonyms</Heading>
          <Text size="small" className="text-ui-fg-subtle">
            Expand queries with common Indian-English and Hinglish equivalents.
          </Text>
        </div>
        {canManage ? (
          <form className="flex flex-col gap-4 border-b border-ui-border-base px-6 py-4 md:flex-row md:items-end" onSubmit={createSynonym}>
            <div className="flex flex-col gap-y-2 md:w-52">
              <Label htmlFor="synonym-term" size="small" weight="plus">
                Term
              </Label>
              <Input
                id="synonym-term"
                data-testid="synonym-term"
                value={term}
                onChange={(event) => setTerm(event.target.value)}
                placeholder="cheap"
              />
            </div>
            <div className="flex flex-col gap-y-2 md:flex-1">
              <Label htmlFor="synonym-list" size="small" weight="plus">
                Synonyms (comma separated)
              </Label>
              <Input
                id="synonym-list"
                data-testid="synonym-list"
                value={synonymText}
                onChange={(event) => setSynonymText(event.target.value)}
                placeholder="budget, affordable, sasta"
              />
            </div>
            <Button type="submit" size="base" isLoading={saving} disabled={saving} data-testid="synonym-add">
              Add synonym
            </Button>
          </form>
        ) : null}
        <div className="overflow-x-auto">
          <Table data-testid="synonym-table">
            <Table.Header>
              <Table.Row>
                <Table.HeaderCell>Term</Table.HeaderCell>
                <Table.HeaderCell>Synonyms</Table.HeaderCell>
                <Table.HeaderCell>Active</Table.HeaderCell>
                <Table.HeaderCell>Updated</Table.HeaderCell>
                {canManage ? <Table.HeaderCell className="text-right">Actions</Table.HeaderCell> : null}
              </Table.Row>
            </Table.Header>
            <Table.Body>
              {synonyms.length === 0 ? (
                <Table.Row>
                  <SpanCell
                    colSpan={canManage ? 5 : 4}
                    className="py-6 text-center txt-small text-ui-fg-subtle"
                  >
                    No synonyms configured.
                  </SpanCell>
                </Table.Row>
              ) : (
                synonyms.map((synonym) => (
                  <Table.Row key={synonym.id} data-testid="synonym-row">
                    <Table.Cell>
                      <Text size="small" weight="plus">
                        {synonym.term}
                      </Text>
                    </Table.Cell>
                    <Table.Cell>
                      <div className="flex flex-wrap gap-1">
                        {(synonym.synonyms ?? []).map((entry) => (
                          <Badge key={entry} size="2xsmall" color="grey">
                            {entry}
                          </Badge>
                        ))}
                      </div>
                    </Table.Cell>
                    <Table.Cell>
                      <Badge size="small" color={synonym.is_active ? "green" : "red"}>
                        {synonym.is_active ? "Active" : "Inactive"}
                      </Badge>
                    </Table.Cell>
                    <Table.Cell>
                      <Text size="xsmall" className="text-ui-fg-subtle">
                        {formatDateTime(synonym.updated_at)}
                      </Text>
                    </Table.Cell>
                    {canManage ? (
                      <Table.Cell className="text-right">
                        <Button
                          size="small"
                          variant="danger"
                          isLoading={busyId === synonym.id}
                          disabled={busyId !== null}
                          onClick={() => void deleteSynonym(synonym)}
                          data-testid={`synonym-delete-${synonym.term}`}
                        >
                          Delete
                        </Button>
                      </Table.Cell>
                    ) : null}
                  </Table.Row>
                ))
              )}
            </Table.Body>
          </Table>
        </div>
      </Container>
    </div>
  );
};
