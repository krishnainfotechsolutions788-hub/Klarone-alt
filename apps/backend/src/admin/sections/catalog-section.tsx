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

interface CatalogQualityProduct {
  product_id: string;
  handle: string;
  title: string;
  status: string;
  thumbnail_present: boolean;
  image_count: number;
  profile_present: boolean;
  enrichment_status: string;
  enrichment_error: string | null;
  search_document_present: boolean;
  embedding_present: boolean;
  missing_spec_fields: string[];
  issues: string[];
  use_case_tags: string[];
  updated_at: string | null;
}

interface CatalogQualityResponse {
  generated_at: string;
  summary: {
    total_products: number;
    missing_profile: number;
    missing_specs: number;
    missing_images: number;
    untagged: number;
    missing_summary: number;
    enrichment_failed: number;
    enrichment_stale: number;
    products_with_issues: number;
  };
  count: number;
  limit: number;
  offset: number;
  products: CatalogQualityProduct[];
}

const ISSUE_OPTIONS: Array<{ value: string; label: string }> = [
  { value: "all", label: "All products" },
  { value: "missing_profile", label: "Missing profile" },
  { value: "missing_specs", label: "Missing specs" },
  { value: "missing_images", label: "Missing images" },
  { value: "untagged", label: "Untagged" },
  { value: "missing_summary", label: "Missing summary" },
  { value: "enrichment_failed", label: "Enrichment failed" },
  { value: "enrichment_stale", label: "Enrichment stale" },
];

function issueColor(issue: string): "red" | "orange" | "blue" | "grey" {
  if (issue === "missing_profile" || issue === "enrichment_failed") return "red";
  if (issue === "missing_specs" || issue === "missing_images") return "orange";
  if (issue === "untagged" || issue === "missing_summary") return "blue";
  return "grey";
}

function key(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `enrich-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export const CatalogSection = ({ me }: { me: AccessMe }) => {
  const canEnrich = hasPermission(me, "catalog.enrich");
  const [data, setData] = useState<CatalogQualityResponse | null>(null);
  const [issue, setIssue] = useState("all");
  const [query, setQuery] = useState("");
  const [appliedQuery, setAppliedQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyProductId, setBusyProductId] = useState<string | null>(null);

  const load = useCallback(async (nextIssue: string, nextQuery: string) => {
    setLoading(true);
    setError(null);
    try {
      const result = await adminFetch<CatalogQualityResponse>("/admin/catalog/quality", {
        query: { issue: nextIssue === "all" ? undefined : nextIssue, q: nextQuery, limit: 50 },
      });
      setData(result);
    } catch (err) {
      setError(adminErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load("all", "");
  }, [load]);

  const applySearch = (event: FormEvent) => {
    event.preventDefault();
    setAppliedQuery(query.trim());
    void load(issue, query.trim());
  };

  const changeIssue = (next: string) => {
    setIssue(next);
    void load(next, appliedQuery);
  };

  const enrich = async (product: CatalogQualityProduct) => {
    setBusyProductId(product.product_id);
    try {
      await adminFetch(`/admin/catalog/products/${product.product_id}/enrich`, {
        method: "POST",
        body: {},
        headers: { "Idempotency-Key": key() },
      });
      toast.success(`Enrichment re-run for ${product.title || product.handle}`);
      await load(issue, appliedQuery);
    } catch (err) {
      toast.error(adminErrorMessage(err));
    } finally {
      setBusyProductId(null);
    }
  };

  const summary = data?.summary;
  const cards = summary
    ? [
        { label: "Total products", value: summary.total_products },
        { label: "Missing profile", value: summary.missing_profile },
        { label: "Missing specs", value: summary.missing_specs },
        { label: "Missing images", value: summary.missing_images },
        { label: "Untagged", value: summary.untagged },
        { label: "Enrichment failed", value: summary.enrichment_failed },
        { label: "Enrichment stale", value: summary.enrichment_stale },
      ]
    : [];

  return (
    <div className="flex flex-col gap-y-4">
      <Container className="p-0">
        <div className="flex flex-col gap-y-1 border-b border-ui-border-base px-6 py-4">
          <Heading level="h2">Catalog Quality</Heading>
          <Text size="small" className="text-ui-fg-subtle">
            Products missing specs, images, tags or a healthy search index.
            {data?.generated_at ? ` Generated ${formatDateTime(data.generated_at)}.` : ""}
          </Text>
        </div>
        {summary ? (
          <div className="grid gap-3 px-6 py-4 sm:grid-cols-2 lg:grid-cols-4" data-testid="catalog-summary">
            {cards.map((card) => (
              <div key={card.label} className="rounded-md border border-ui-border-base px-4 py-3">
                <Text size="xsmall" className="text-ui-fg-subtle">
                  {card.label}
                </Text>
                <Text size="large" weight="plus">
                  {card.value}
                </Text>
              </div>
            ))}
          </div>
        ) : null}
        <form className="flex flex-col gap-4 border-t border-ui-border-base px-6 py-4 md:flex-row md:items-end" onSubmit={applySearch}>
          <div className="flex flex-col gap-y-2 md:w-64">
            <Label size="small" weight="plus">
              Issue
            </Label>
            <Select value={issue} onValueChange={changeIssue}>
              <Select.Trigger data-testid="catalog-filter-issue" className="w-full">
                <Select.Value />
              </Select.Trigger>
              <Select.Content>
                {ISSUE_OPTIONS.map((option) => (
                  <Select.Item key={option.value} value={option.value}>
                    {option.label}
                  </Select.Item>
                ))}
              </Select.Content>
            </Select>
          </div>
          <div className="flex flex-col gap-y-2 md:flex-1">
            <Label htmlFor="catalog-search" size="small" weight="plus">
              Search title or handle
            </Label>
            <Input
              id="catalog-search"
              data-testid="catalog-search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="e.g. thinkpad"
            />
          </div>
          <div className="flex gap-2">
            <Button type="submit" size="base" variant="secondary" data-testid="catalog-search-submit">
              Filter
            </Button>
            <Button
              type="button"
              size="base"
              variant="transparent"
              onClick={() => {
                setIssue("all");
                setQuery("");
                setAppliedQuery("");
                void load("all", "");
              }}
            >
              Reset
            </Button>
          </div>
        </form>
      </Container>

      {error ? (
        <Alert variant="error">
          <div className="flex items-center justify-between gap-3">
            <span>{error}</span>
            <Button size="small" variant="secondary" onClick={() => void load(issue, appliedQuery)}>
              Retry
            </Button>
          </div>
        </Alert>
      ) : null}

      <Container className="p-0">
        <div className="flex items-center justify-between border-b border-ui-border-base px-6 py-3">
          <Text size="small" className="text-ui-fg-subtle">
            {loading ? "Loading catalog..." : `${data?.count ?? 0} products match`}
          </Text>
        </div>
        <div className="overflow-x-auto">
          <Table data-testid="catalog-table">
            <Table.Header>
              <Table.Row>
                <Table.HeaderCell>Product</Table.HeaderCell>
                <Table.HeaderCell>Status</Table.HeaderCell>
                <Table.HeaderCell>Enrichment</Table.HeaderCell>
                <Table.HeaderCell>Issues</Table.HeaderCell>
                <Table.HeaderCell>Images</Table.HeaderCell>
                <Table.HeaderCell>Missing specs</Table.HeaderCell>
                {canEnrich ? <Table.HeaderCell className="text-right">Actions</Table.HeaderCell> : null}
              </Table.Row>
            </Table.Header>
            <Table.Body>
              {!data || data.products.length === 0 ? (
                <Table.Row>
                  <SpanCell
                    colSpan={canEnrich ? 7 : 6}
                    className="py-6 text-center txt-small text-ui-fg-subtle"
                  >
                    {loading ? "Loading..." : "No products match these filters."}
                  </SpanCell>
                </Table.Row>
              ) : (
                data.products.map((product) => (
                  <Table.Row key={product.product_id} data-testid="catalog-row">
                    <Table.Cell>
                      <div className="flex flex-col">
                        <Text size="small" weight="plus">
                          {product.title || product.handle}
                        </Text>
                        <Text size="xsmall" className="text-ui-fg-subtle">
                          {product.handle} · {product.product_id}
                        </Text>
                      </div>
                    </Table.Cell>
                    <Table.Cell>
                      <Badge size="small" color={product.status === "published" ? "green" : "grey"}>
                        {product.status || "draft"}
                      </Badge>
                    </Table.Cell>
                    <Table.Cell>
                      <div className="flex flex-col gap-y-1">
                        <Badge size="small" color={product.enrichment_status === "complete" ? "green" : product.enrichment_status === "failed" ? "red" : "orange"}>
                          {product.enrichment_status}
                        </Badge>
                        {product.enrichment_error ? (
                          <Text size="xsmall" className="text-ui-fg-subtle">
                            {product.enrichment_error}
                          </Text>
                        ) : null}
                      </div>
                    </Table.Cell>
                    <Table.Cell>
                      <div className="flex flex-wrap gap-1">
                        {product.issues.length === 0 ? (
                          <Text size="xsmall" className="text-ui-fg-subtle">
                            None
                          </Text>
                        ) : (
                          product.issues.map((issueName) => (
                            <Badge key={issueName} size="2xsmall" color={issueColor(issueName)}>
                              {issueName}
                            </Badge>
                          ))
                        )}
                      </div>
                    </Table.Cell>
                    <Table.Cell>{product.image_count}</Table.Cell>
                    <Table.Cell>
                      <Text size="xsmall" className="text-ui-fg-subtle">
                        {product.missing_spec_fields.length > 0
                          ? product.missing_spec_fields.join(", ")
                          : "-"}
                      </Text>
                    </Table.Cell>
                    {canEnrich ? (
                      <Table.Cell className="text-right">
                        <Button
                          size="small"
                          variant="secondary"
                          isLoading={busyProductId === product.product_id}
                          disabled={busyProductId !== null}
                          onClick={() => void enrich(product)}
                          data-testid={`catalog-enrich-${product.product_id}`}
                        >
                          Re-enrich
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
