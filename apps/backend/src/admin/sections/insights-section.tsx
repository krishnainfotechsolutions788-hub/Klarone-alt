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
import { formatDateTime, formatPaise, type AccessMe } from "../components/shell";
import { adminErrorMessage, adminFetch } from "../lib/client";

interface SalesSummary {
  orders: number;
  cancelled_orders: number;
  net_orders: number;
  revenue_paise: number;
  gross_revenue_paise: number;
  prepaid_orders: number;
  prepaid_revenue_paise: number;
  cod_orders: number;
  cod_revenue_paise: number;
  cod_share: number;
  aov_paise: number;
  net_aov_paise: number;
  refunds_processed_paise: number;
  refund_requests: number;
  credit_notes_issued: number;
  credit_notes_total_paise: number;
}

interface SalesInsight {
  period: { from: string; to: string; days: number };
  summary: SalesSummary;
  daily: Array<Record<string, unknown>>;
}

interface CodInsight {
  period: { from: string; to: string };
  share: { cod_orders: number; all_orders: number; cod_order_share: number };
  rto: {
    rto_orders: number;
    delivered_orders: number;
    cancelled_orders: number;
    rto_rate: number;
  };
  remittance: {
    pending_orders: number;
    pending_amount_paise: number;
    reconciled_orders: number;
    reconciled_amount_paise: number;
  };
}

interface FunnelStage {
  stage: string;
  count: number | null;
  available: boolean;
  rate_from_previous: number | null;
  rate_from_start: number | null;
  source: string;
}

interface FunnelInsight {
  period: { from: string; to: string };
  stages: FunnelStage[];
  note?: string;
}

function istBoundary(value: string, endOfDay: boolean): string | undefined {
  if (!value) return undefined;
  const parsed = new Date(`${value}T${endOfDay ? "23:59:59.999" : "00:00:00.000"}+05:30`);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed.toISOString();
}

function percent(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return "-";
  return `${(Number(value) * 100).toFixed(1)}%`;
}

export const InsightsSection = ({ me: _me }: { me: AccessMe }) => {
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [sales, setSales] = useState<SalesInsight | null>(null);
  const [cod, setCod] = useState<CodInsight | null>(null);
  const [funnel, setFunnel] = useState<FunnelInsight | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (from: string, to: string) => {
    setLoading(true);
    setError(null);
    try {
      const query = {
        from: istBoundary(from, false),
        to: istBoundary(to, true),
      };
      const [salesResult, codResult, funnelResult] = await Promise.all([
        adminFetch<SalesInsight>("/admin/insights/sales", { query }),
        adminFetch<CodInsight>("/admin/insights/cod", { query }),
        adminFetch<FunnelInsight>("/admin/insights/funnel", { query }),
      ]);
      setSales(salesResult);
      setCod(codResult);
      setFunnel(funnelResult);
    } catch (err) {
      setError(adminErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load("", "");
  }, [load]);

  const applyRange = (event: FormEvent) => {
    event.preventDefault();
    void load(fromDate, toDate);
  };

  const summary = sales?.summary;

  return (
    <div className="flex flex-col gap-y-4">
      <Container className="p-0">
        <div className="flex flex-col gap-y-1 border-b border-ui-border-base px-6 py-4">
          <Heading level="h2">Insights</Heading>
          <Text size="small" className="text-ui-fg-subtle">
            Aggregate, PII-free views computed from live database queries (OD-A07 interim approach).
          </Text>
        </div>
        <form className="flex flex-wrap items-end gap-4 px-6 py-4" onSubmit={applyRange}>
          <div className="flex flex-col gap-y-2">
            <Label htmlFor="insights-from" size="small" weight="plus">
              From (IST)
            </Label>
            <Input
              id="insights-from"
              data-testid="insights-from"
              type="date"
              value={fromDate}
              onChange={(event) => setFromDate(event.target.value)}
            />
          </div>
          <div className="flex flex-col gap-y-2">
            <Label htmlFor="insights-to" size="small" weight="plus">
              To (IST)
            </Label>
            <Input
              id="insights-to"
              data-testid="insights-to"
              type="date"
              value={toDate}
              onChange={(event) => setToDate(event.target.value)}
            />
          </div>
          <Button type="submit" size="small" variant="secondary" data-testid="insights-apply">
            Apply range
          </Button>
          <Text size="xsmall" className="text-ui-fg-subtle">
            {sales?.period
              ? `${formatDateTime(sales.period.from)} to ${formatDateTime(sales.period.to)} (${sales.period.days} days)`
              : "Defaults to the last 30 days."}
          </Text>
        </form>
      </Container>

      {error ? (
        <Alert variant="error">
          <div className="flex items-center justify-between gap-3">
            <span>{error}</span>
            <Button size="small" variant="secondary" onClick={() => void load(fromDate, toDate)}>
              Retry
            </Button>
          </div>
        </Alert>
      ) : null}

      {loading && !summary ? (
        <Container className="p-6">
          <Text size="small" className="text-ui-fg-subtle">
            Loading insights...
          </Text>
        </Container>
      ) : null}

      {summary ? (
        <Container className="p-0">
          <div className="border-b border-ui-border-base px-6 py-4">
            <Heading level="h2">Sales</Heading>
          </div>
          <div className="grid gap-3 px-6 py-4 sm:grid-cols-2 lg:grid-cols-4" data-testid="insights-sales">
            <Metric label="Net orders" value={summary.net_orders} hint={`${summary.cancelled_orders} cancelled`} />
            <Metric label="Net revenue" value={formatPaise(summary.revenue_paise)} hint={`Gross ${formatPaise(summary.gross_revenue_paise)}`} />
            <Metric label="Net AOV" value={formatPaise(summary.net_aov_paise)} hint={`AOV ${formatPaise(summary.aov_paise)}`} />
            <Metric label="COD share" value={percent(summary.cod_share)} hint={`${summary.cod_orders} COD orders`} />
            <Metric label="Prepaid" value={`${summary.prepaid_orders} orders`} hint={formatPaise(summary.prepaid_revenue_paise)} />
            <Metric label="COD" value={`${summary.cod_orders} orders`} hint={formatPaise(summary.cod_revenue_paise)} />
            <Metric label="Refunds processed" value={formatPaise(summary.refunds_processed_paise)} hint={`${summary.refund_requests} requests`} />
            <Metric label="Credit notes" value={String(summary.credit_notes_issued)} hint={formatPaise(summary.credit_notes_total_paise)} />
          </div>
        </Container>
      ) : null}

      {cod ? (
        <Container className="p-0">
          <div className="border-b border-ui-border-base px-6 py-4">
            <Heading level="h2">COD &amp; RTO</Heading>
          </div>
          <div className="grid gap-3 px-6 py-4 sm:grid-cols-2 lg:grid-cols-4" data-testid="insights-cod">
            <Metric label="COD orders" value={cod.share.cod_orders} hint={`of ${cod.share.all_orders} total`} />
            <Metric label="RTO rate" value={percent(cod.rto.rto_rate)} hint={`${cod.rto.rto_orders} RTO / ${cod.rto.delivered_orders} delivered`} />
            <Metric label="Remittance pending" value={cod.remittance.pending_orders} hint={formatPaise(cod.remittance.pending_amount_paise)} />
            <Metric label="Reconciled" value={cod.remittance.reconciled_orders} hint={formatPaise(cod.remittance.reconciled_amount_paise)} />
          </div>
        </Container>
      ) : null}

      {funnel ? (
        <Container className="p-0">
          <div className="flex flex-col gap-y-1 border-b border-ui-border-base px-6 py-4">
            <Heading level="h2">Funnel</Heading>
            {funnel.note ? (
              <Text size="small" className="text-ui-fg-subtle">
                {funnel.note}
              </Text>
            ) : null}
          </div>
          <div className="overflow-x-auto">
            <Table data-testid="insights-funnel">
              <Table.Header>
                <Table.Row>
                  <Table.HeaderCell>Stage</Table.HeaderCell>
                  <Table.HeaderCell>Count</Table.HeaderCell>
                  <Table.HeaderCell>From previous</Table.HeaderCell>
                  <Table.HeaderCell>From start</Table.HeaderCell>
                  <Table.HeaderCell>Source</Table.HeaderCell>
                </Table.Row>
              </Table.Header>
              <Table.Body>
                {funnel.stages.map((stage) => (
                  <Table.Row key={stage.stage}>
                    <Table.Cell>
                      <Text size="small" weight="plus">
                        {stage.stage}
                      </Text>
                    </Table.Cell>
                    <Table.Cell>
                      {stage.available && stage.count !== null ? (
                        stage.count
                      ) : (
                        <Badge size="small" color="grey">
                          Not tracked here
                        </Badge>
                      )}
                    </Table.Cell>
                    <Table.Cell>{percent(stage.rate_from_previous)}</Table.Cell>
                    <Table.Cell>{percent(stage.rate_from_start)}</Table.Cell>
                    <Table.Cell>
                      <Text size="xsmall" className="text-ui-fg-subtle">
                        {stage.source}
                      </Text>
                    </Table.Cell>
                  </Table.Row>
                ))}
              </Table.Body>
            </Table>
          </div>
        </Container>
      ) : null}
    </div>
  );
};

const Metric = ({ label, value, hint }: { label: string; value: string | number; hint?: string }) => {
  return (
    <div className="rounded-md border border-ui-border-base px-4 py-3">
      <Text size="xsmall" className="text-ui-fg-subtle">
        {label}
      </Text>
      <Text size="large" weight="plus">
        {value}
      </Text>
      {hint ? (
        <Text size="xsmall" className="text-ui-fg-subtle">
          {hint}
        </Text>
      ) : null}
    </div>
  );
};
