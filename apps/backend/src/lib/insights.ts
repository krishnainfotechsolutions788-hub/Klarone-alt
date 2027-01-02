import type { MedusaContainer } from "@medusajs/framework/types";
import { CheckoutError } from "./api";
import { parseAiDateRange } from "./ai-admin";
import { getPg, rowsOf } from "./pg";

function int(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.trunc(parsed) : 0;
}

function num(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function rate(numerator: number, denominator: number): number {
  if (!denominator || denominator <= 0) return 0;
  return Math.round((numerator / denominator) * 10000) / 10000;
}

export function parseInsightsRange(
  fromRaw: unknown,
  toRaw: unknown,
  defaultDays = 30
): { from: Date; to: Date } {
  return parseAiDateRange(fromRaw, toRaw, defaultDays);
}

function isoDayRange(from: Date, to: Date): { from: string; to: string } {
  return { from: from.toISOString(), to: to.toISOString() };
}

// Reusable order-revenue SQL fragment. Medusa stores INR order totals in
// whole-rupee major units, so they are converted to integer paise.
const ORDER_TOTAL_PAISE_SQL = `round(coalesce(
  nullif(om.totals->>'original_order_total', '')::numeric,
  nullif(om.totals->>'current_order_total', '')::numeric,
  0
) * 100)::bigint`;

const ORDER_BASE_SQL = `
  from "order" o
  left join lateral (
    select os.totals
      from "order_summary" os
     where os.order_id = o.id and os.deleted_at is null
     order by os.version desc
     limit 1
  ) om on true
  left join "order_operations" oo on oo.order_id = o.id
  where o.deleted_at is null
    and o.is_draft_order = false
    and o.created_at >= ? and o.created_at <= ?
`;

// ---------------------------------------------------------------------------
// Sales
// ---------------------------------------------------------------------------

export interface SalesSummary {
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
  refunds_requested_paise: number;
  refund_requests: number;
  credit_notes_issued: number;
  credit_notes_total_paise: number;
}

export interface SalesDailyRow {
  date: string;
  orders: number;
  cancelled_orders: number;
  revenue_paise: number;
  prepaid_orders: number;
  prepaid_revenue_paise: number;
  cod_orders: number;
  cod_revenue_paise: number;
  aov_paise: number;
}

export interface SalesInsight {
  period: { from: string; to: string; days: number };
  summary: SalesSummary;
  daily: SalesDailyRow[];
  by_payment_method: Array<{
    payment_method: string;
    orders: number;
    revenue_paise: number;
    aov_paise: number;
    share: number;
  }>;
}

export async function getSalesInsights(
  container: MedusaContainer,
  range: { from: Date; to: Date }
): Promise<SalesInsight> {
  const pg = getPg(container);
  const params = [range.from, range.to];

  const [dailyRows, totalsRows, refundRows, creditRows] = await Promise.all([
    pg.raw(
      `select to_char(o.created_at at time zone 'Asia/Kolkata', 'YYYY-MM-DD') as day,
              count(*)::int as orders,
              count(*) filter (where o.canceled_at is not null)::int as cancelled_orders,
              coalesce(sum(${ORDER_TOTAL_PAISE_SQL}) filter (where o.canceled_at is null), 0)::bigint as revenue_paise,
              count(*) filter (where coalesce(oo.payment_method, 'prepaid') = 'prepaid' and o.canceled_at is null)::int as prepaid_orders,
              coalesce(sum(${ORDER_TOTAL_PAISE_SQL}) filter (
                where coalesce(oo.payment_method, 'prepaid') = 'prepaid' and o.canceled_at is null
              ), 0)::bigint as prepaid_revenue_paise,
              count(*) filter (where coalesce(oo.payment_method, 'prepaid') = 'cod' and o.canceled_at is null)::int as cod_orders,
              coalesce(sum(${ORDER_TOTAL_PAISE_SQL}) filter (
                where coalesce(oo.payment_method, 'prepaid') = 'cod' and o.canceled_at is null
              ), 0)::bigint as cod_revenue_paise
         ${ORDER_BASE_SQL}
        group by 1
        order by 1 asc`,
      params
    ),
    pg.raw(
      `select count(*)::int as orders,
              count(*) filter (where o.canceled_at is not null)::int as cancelled_orders,
              count(*) filter (where o.canceled_at is null)::int as net_orders,
              coalesce(sum(${ORDER_TOTAL_PAISE_SQL}), 0)::bigint as gross_revenue_paise,
              coalesce(sum(${ORDER_TOTAL_PAISE_SQL}) filter (where o.canceled_at is null), 0)::bigint as revenue_paise,
              count(*) filter (where coalesce(oo.payment_method, 'prepaid') = 'prepaid' and o.canceled_at is null)::int as prepaid_orders,
              coalesce(sum(${ORDER_TOTAL_PAISE_SQL}) filter (
                where coalesce(oo.payment_method, 'prepaid') = 'prepaid' and o.canceled_at is null
              ), 0)::bigint as prepaid_revenue_paise,
              count(*) filter (where coalesce(oo.payment_method, 'prepaid') = 'cod' and o.canceled_at is null)::int as cod_orders,
              coalesce(sum(${ORDER_TOTAL_PAISE_SQL}) filter (
                where coalesce(oo.payment_method, 'prepaid') = 'cod' and o.canceled_at is null
              ), 0)::bigint as cod_revenue_paise
         ${ORDER_BASE_SQL}`,
      params
    ),
    pg.raw(
      `select coalesce(sum(amount_paise) filter (where status = 'processed'), 0)::bigint as processed_paise,
              coalesce(sum(amount_paise) filter (where status = 'requested'), 0)::bigint as requested_paise,
              count(*)::int as requests
         from "refund_detail"
        where created_at >= ? and created_at <= ?`,
      params
    ),
    pg.raw(
      `select count(*)::int as issued,
              coalesce(sum(total_paise), 0)::bigint as total_paise
         from "credit_note"
        where issued_at >= ? and issued_at <= ?`,
      params
    ),
  ]);

  const totals = rowsOf<any>(totalsRows)[0] ?? {};
  const refunds = rowsOf<any>(refundRows)[0] ?? {};
  const credits = rowsOf<any>(creditRows)[0] ?? {};

  const orders = int(totals.orders);
  const cancelled = int(totals.cancelled_orders);
  const netOrders = int(totals.net_orders);
  const revenue = int(totals.revenue_paise);
  const grossRevenue = int(totals.gross_revenue_paise);
  const prepaidOrders = int(totals.prepaid_orders);
  const prepaidRevenue = int(totals.prepaid_revenue_paise);
  const codOrders = int(totals.cod_orders);
  const codRevenue = int(totals.cod_revenue_paise);

  const daily: SalesDailyRow[] = rowsOf<any>(dailyRows).map((row) => {
    const dayOrders = int(row.orders);
    const dayCancelled = int(row.cancelled_orders);
    const dayRevenue = int(row.revenue_paise);
    const net = Math.max(0, dayOrders - dayCancelled);
    return {
      date: String(row.day),
      orders: dayOrders,
      cancelled_orders: dayCancelled,
      revenue_paise: dayRevenue,
      prepaid_orders: int(row.prepaid_orders),
      prepaid_revenue_paise: int(row.prepaid_revenue_paise),
      cod_orders: int(row.cod_orders),
      cod_revenue_paise: int(row.cod_revenue_paise),
      aov_paise: net > 0 ? Math.round(dayRevenue / net) : 0,
    };
  });

  const periodDays = Math.max(
    1,
    Math.round((range.to.getTime() - range.from.getTime()) / (24 * 60 * 60 * 1000))
  );

  return {
    period: { ...isoDayRange(range.from, range.to), days: periodDays },
    summary: {
      orders,
      cancelled_orders: cancelled,
      net_orders: netOrders,
      revenue_paise: revenue,
      gross_revenue_paise: grossRevenue,
      prepaid_orders: prepaidOrders,
      prepaid_revenue_paise: prepaidRevenue,
      cod_orders: codOrders,
      cod_revenue_paise: codRevenue,
      cod_share: rate(codOrders, netOrders),
      aov_paise: orders > 0 ? Math.round(grossRevenue / orders) : 0,
      net_aov_paise: netOrders > 0 ? Math.round(revenue / netOrders) : 0,
      refunds_processed_paise: int(refunds.processed_paise),
      refunds_requested_paise: int(refunds.requested_paise),
      refund_requests: int(refunds.requests),
      credit_notes_issued: int(credits.issued),
      credit_notes_total_paise: int(credits.total_paise),
    },
    daily,
    by_payment_method: [
      {
        payment_method: "prepaid",
        orders: prepaidOrders,
        revenue_paise: prepaidRevenue,
        aov_paise: prepaidOrders > 0 ? Math.round(prepaidRevenue / prepaidOrders) : 0,
        share: rate(prepaidOrders, netOrders),
      },
      {
        payment_method: "cod",
        orders: codOrders,
        revenue_paise: codRevenue,
        aov_paise: codOrders > 0 ? Math.round(codRevenue / codOrders) : 0,
        share: rate(codOrders, netOrders),
      },
    ],
  };
}

// ---------------------------------------------------------------------------
// Funnel
// ---------------------------------------------------------------------------

export interface FunnelStage {
  stage: string;
  count: number | null;
  available: boolean;
  rate_from_previous: number | null;
  rate_from_start: number | null;
  source: string;
}

export async function getFunnelInsights(
  container: MedusaContainer,
  range: { from: Date; to: Date }
) {
  const pg = getPg(container);
  const params = [range.from, range.to];
  const [searchRows, aiRows, pdpRows, cartRows, checkoutRows, purchaseRows] =
    await Promise.all([
      pg.raw(
        `select count(*)::int as searches,
                count(distinct session_hash)::int as sessions,
                count(*) filter (where clicked_product_id is not null)::int as clicks
           from "search_log"
          where created_at >= ? and created_at <= ?`,
        params
      ),
      pg.raw(
        `select count(*)::int as sessions,
                coalesce(sum(total_turns), 0)::int as turns
           from "ai_session"
          where deleted_at is null and created_at >= ? and created_at <= ?`,
        params
      ),
      pg.raw(
        `select count(*)::int as events,
                count(distinct coalesce(product_id, session_id))::int as engaged
           from "ai_outcome_event"
          where event_type = 'pdp_click' and created_at >= ? and created_at <= ?`,
        params
      ),
      pg.raw(
        `select count(distinct cart_id)::int as carts
           from "checkout_session"
          where deleted_at is null and created_at >= ? and created_at <= ?`,
        params
      ),
      pg.raw(
        `select count(*)::int as checkouts,
                count(*) filter (where status in ('confirmed', 'refunded'))::int as completed_checkouts,
                count(distinct cart_id)::int as carts
           from "checkout_session"
          where deleted_at is null and created_at >= ? and created_at <= ?`,
        params
      ),
      pg.raw(
        `select count(*)::int as purchases,
                count(*) filter (where o.canceled_at is null)::int as net_purchases
           from "order" o
          where o.deleted_at is null and o.is_draft_order = false
            and o.created_at >= ? and o.created_at <= ?`,
        params
      ),
    ]);

  const search = rowsOf<any>(searchRows)[0] ?? {};
  const ai = rowsOf<any>(aiRows)[0] ?? {};
  const pdp = rowsOf<any>(pdpRows)[0] ?? {};
  const cart = rowsOf<any>(cartRows)[0] ?? {};
  const checkout = rowsOf<any>(checkoutRows)[0] ?? {};
  const purchase = rowsOf<any>(purchaseRows)[0] ?? {};

  const searchClicks = int(search.clicks);
  const aiPdp = int(pdp.events);
  const pdpTotal = searchClicks + aiPdp;

  const rawStages: Array<{
    stage: string;
    count: number | null;
    source: string;
  }> = [
    {
      stage: "views",
      count: null,
      source: "storefront page views are tracked by GA4/PostHog (not stored in backend DB)",
    },
    {
      stage: "search",
      count: int(search.searches),
      source: "search_log rows",
    },
    {
      stage: "ai_consult",
      count: int(ai.sessions),
      source: "ai_session rows",
    },
    {
      stage: "pdp_engagement",
      count: pdpTotal,
      source: "search_log clicks + ai_outcome_event pdp_click",
    },
    {
      stage: "cart",
      count: int(cart.carts),
      source: "distinct checkout_session.cart_id",
    },
    {
      stage: "checkout",
      count: int(checkout.checkouts),
      source: "checkout_session rows",
    },
    {
      stage: "purchase",
      count: int(purchase.purchases),
      source: "order rows",
    },
  ];

  const firstAvailable = rawStages.find((stage) => stage.count !== null);
  const startCount = firstAvailable?.count ?? 0;
  let previous: number | null = null;
  const stages: FunnelStage[] = rawStages.map((entry) => {
    if (entry.count === null) {
      return {
        ...entry,
        available: false,
        rate_from_previous: null,
        rate_from_start: null,
      };
    }
    const current = entry.count;
    const fromPrevious = previous === null ? null : rate(current, previous);
    const fromStart = rate(current, startCount);
    previous = current;
    return {
      ...entry,
      available: true,
      rate_from_previous: fromPrevious,
      rate_from_start: fromStart,
    };
  });

  return {
    period: isoDayRange(range.from, range.to),
    stages,
    stages_by_key: Object.fromEntries(
      stages.map((stage) => [stage.stage, stage.count])
    ) as Record<string, number | null>,
    search: {
      total_searches: int(search.searches),
      distinct_sessions: int(search.sessions),
      result_clicks: searchClicks,
    },
    ai: {
      sessions: int(ai.sessions),
      turns: int(ai.turns),
      pdp_clicks: aiPdp,
    },
    checkout: {
      started: int(checkout.checkouts),
      completed: int(checkout.completed_checkouts),
      purchases: int(purchase.purchases),
      net_purchases: int(purchase.net_purchases),
      checkout_to_purchase_rate: rate(
        int(purchase.purchases),
        int(checkout.checkouts)
      ),
    },
    note:
      "Views are tracked by GA4/PostHog and are not available from the backend database; funnel rates start from the first tracked backend stage.",
  };
}

// ---------------------------------------------------------------------------
// COD / RTO / remittance
// ---------------------------------------------------------------------------

export async function getCodInsights(
  container: MedusaContainer,
  range: { from: Date; to: Date }
) {
  const pg = getPg(container);
  const params = [range.from, range.to];

  const [statusRows, remitStatusRows, dailyRows, totalsRows, pendingRows, reconciledRows] =
    await Promise.all([
      pg.raw(
        `select coalesce(oo.cod_status, 'not_applicable') as status,
                count(*)::int as orders,
                coalesce(sum(round(coalesce(
                  nullif(om.totals->>'original_order_total', '')::numeric,
                  nullif(om.totals->>'current_order_total', '')::numeric,
                  0
                ) * 100)::bigint), 0)::bigint as revenue_paise,
                coalesce(sum(oo.cod_amount_due_paise), 0)::bigint as amount_due_paise
           from "order" o
           left join lateral (
             select os.totals from "order_summary" os
              where os.order_id = o.id and os.deleted_at is null
              order by os.version desc limit 1
           ) om on true
           left join "order_operations" oo on oo.order_id = o.id
          where o.deleted_at is null and o.is_draft_order = false
            and o.created_at >= ? and o.created_at <= ?
            and coalesce(oo.payment_method, 'prepaid') = 'cod'
          group by 1
          order by 2 desc`,
        params
      ),
      pg.raw(
        `select status, count(*)::int as remittances, coalesce(sum(amount_paise), 0)::bigint as amount_paise
           from "cod_remittance"
          where remitted_at >= ? and remitted_at <= ?
          group by 1
          order by 1 asc`,
        params
      ),
      pg.raw(
        `select to_char(o.created_at at time zone 'Asia/Kolkata', 'YYYY-MM-DD') as day,
                count(*)::int as cod_orders,
                count(*) filter (where oo.cod_status = 'delivered')::int as delivered,
                count(*) filter (where oo.cod_status = 'remittance_pending')::int as remittance_pending,
                count(*) filter (where oo.cod_status = 'settled')::int as settled,
                count(*) filter (where oo.cod_status = 'rto')::int as rto,
                count(*) filter (where oo.cod_status in ('cancelled', 'canceled'))::int as cancelled,
                coalesce(sum(oo.cod_amount_due_paise), 0)::bigint as amount_due_paise
           from "order" o
           left join "order_operations" oo on oo.order_id = o.id
          where o.deleted_at is null and o.is_draft_order = false
            and o.created_at >= ? and o.created_at <= ?
            and coalesce(oo.payment_method, 'prepaid') = 'cod'
          group by 1
          order by 1 asc`,
        params
      ),
      pg.raw(
        `select count(*)::int as all_orders,
                count(*) filter (where coalesce(oo.payment_method, 'prepaid') = 'cod' and o.canceled_at is null)::int as cod_orders,
                coalesce(sum(round(coalesce(
                  nullif(om.totals->>'original_order_total', '')::numeric,
                  nullif(om.totals->>'current_order_total', '')::numeric,
                  0
                ) * 100)::bigint) filter (where o.canceled_at is null), 0)::bigint as all_revenue_paise,
                coalesce(sum(round(coalesce(
                  nullif(om.totals->>'original_order_total', '')::numeric,
                  nullif(om.totals->>'current_order_total', '')::numeric,
                  0
                ) * 100)::bigint) filter (
                  where coalesce(oo.payment_method, 'prepaid') = 'cod' and o.canceled_at is null
                ), 0)::bigint as cod_revenue_paise
           from "order" o
           left join lateral (
             select os.totals from "order_summary" os
              where os.order_id = o.id and os.deleted_at is null
              order by os.version desc limit 1
           ) om on true
           left join "order_operations" oo on oo.order_id = o.id
          where o.deleted_at is null and o.is_draft_order = false
            and o.created_at >= ? and o.created_at <= ?`,
        params
      ),
      pg.raw(
        `select count(*)::int as orders,
                coalesce(sum(oo.cod_amount_due_paise), 0)::bigint as amount_paise
           from "order" o
           join "order_operations" oo on oo.order_id = o.id
          where o.deleted_at is null and o.is_draft_order = false
            and oo.payment_method = 'cod'
            and oo.cod_status in ('delivered', 'remittance_pending')`,
        []
      ),
      pg.raw(
        `select count(distinct cro.order_id)::int as orders,
                coalesce(sum(cro.amount_paise), 0)::bigint as amount_paise
           from "cod_remittance_order" cro
           join "cod_remittance" cr on cr.id = cro.remittance_id
          where cr.status = 'reconciled'`,
        []
      ),
    ]);

  const statusRowsData = rowsOf<any>(statusRows);
  const byStatus: Record<string, { orders: number; revenue_paise: number; amount_due_paise: number }> = {};
  for (const row of statusRowsData) {
    byStatus[String(row.status)] = {
      orders: int(row.orders),
      revenue_paise: int(row.revenue_paise),
      amount_due_paise: int(row.amount_due_paise),
    };
  }
  const statusCount = (statuses: string[]) =>
    statuses.reduce((sum, status) => sum + (byStatus[status]?.orders ?? 0), 0);

  const codOrders = statusRowsData.reduce((sum, row) => sum + int(row.orders), 0);
  const codRevenue = statusRowsData.reduce((sum, row) => sum + int(row.revenue_paise), 0);
  const deliveredCount =
    statusCount(["delivered"]) +
    statusCount(["remittance_pending"]) +
    statusCount(["settled"]);
  const rtoCount = statusCount(["rto"]);
  const cancelledCount = statusCount(["cancelled", "canceled"]);

  const totals = rowsOf<any>(totalsRows)[0] ?? {};
  const allOrders = int(totals.all_orders);
  const allRevenue = int(totals.all_revenue_paise);
  const netCodOrders = int(totals.cod_orders);
  const netCodRevenue = int(totals.cod_revenue_paise);

  const pending = rowsOf<any>(pendingRows)[0] ?? {};
  const reconciled = rowsOf<any>(reconciledRows)[0] ?? {};

  const remittancesByStatus: Record<
    string,
    { remittances: number; amount_paise: number }
  > = {};
  for (const row of rowsOf<any>(remitStatusRows)) {
    remittancesByStatus[String(row.status)] = {
      remittances: int(row.remittances),
      amount_paise: int(row.amount_paise),
    };
  }

  return {
    period: isoDayRange(range.from, range.to),
    share: {
      cod_orders: netCodOrders,
      all_orders: allOrders,
      cod_order_share: rate(netCodOrders, allOrders),
      cod_revenue_paise: netCodRevenue,
      all_revenue_paise: allRevenue,
      cod_revenue_share: rate(netCodRevenue, allRevenue),
    },
    cod_orders: codOrders,
    cod_revenue_paise: codRevenue,
    status_breakdown: statusRowsData.map((row) => ({
      cod_status: String(row.status),
      orders: int(row.orders),
      revenue_paise: int(row.revenue_paise),
      amount_due_paise: int(row.amount_due_paise),
    })),
    rto: {
      rto_orders: rtoCount,
      delivered_orders: deliveredCount,
      cancelled_orders: cancelledCount,
      rto_rate: rate(rtoCount, deliveredCount + rtoCount),
    },
    remittance: {
      status_breakdown: rowsOf<any>(remitStatusRows).map((row) => ({
        status: String(row.status),
        remittances: int(row.remittances),
        amount_paise: int(row.amount_paise),
      })),
      remittances_by_status: remittancesByStatus,
      pending_orders: int(pending.orders),
      pending_amount_paise: int(pending.amount_paise),
      reconciled_orders: int(reconciled.orders),
      reconciled_amount_paise: int(reconciled.amount_paise),
    },
    daily: rowsOf<any>(dailyRows).map((row) => ({
      date: String(row.day),
      cod_orders: int(row.cod_orders),
      delivered: int(row.delivered),
      remittance_pending: int(row.remittance_pending),
      settled: int(row.settled),
      rto: int(row.rto),
      cancelled: int(row.cancelled),
      amount_due_paise: int(row.amount_due_paise),
    })),
  };
}

// ---------------------------------------------------------------------------
// AI attribution
// ---------------------------------------------------------------------------

export async function getAiAttributionInsights(
  container: MedusaContainer,
  range: { from: Date; to: Date }
) {
  const pg = getPg(container);
  const params = [range.from, range.to];

  const [sessionRows, eventRows, outcomeOrderRows, dailyRows, overallRows] =
    await Promise.all([
      pg.raw(
        `select count(*)::int as sessions,
                coalesce(sum(total_turns), 0)::int as turns,
                count(*) filter (where fallback_used)::int as fallback_sessions,
                coalesce(sum(estimated_cost_usd_micros), 0)::bigint as cost_micros
           from "ai_session"
          where deleted_at is null and created_at >= ? and created_at <= ?`,
        params
      ),
      pg.raw(
        `select event_type,
                count(*)::int as events,
                count(distinct session_id)::int as sessions
           from "ai_outcome_event"
          where created_at >= ? and created_at <= ?
          group by 1
          order by 1 asc`,
        params
      ),
      pg.raw(
        `with purchase_events as (
           select distinct oe.order_id, oe.session_id
             from "ai_outcome_event" oe
            where oe.event_type = 'purchase'
              and oe.order_id is not null
              and oe.created_at >= ? and oe.created_at <= ?
         )
         select count(*)::int as attributed_orders,
                count(distinct pe.session_id)::int as purchase_sessions,
                coalesce(sum(round(coalesce(
                  nullif(om.totals->>'original_order_total', '')::numeric,
                  nullif(om.totals->>'current_order_total', '')::numeric,
                  0
                ) * 100)::bigint), 0)::bigint as attributed_revenue_paise
           from purchase_events pe
           join "order" o on o.id = pe.order_id and o.deleted_at is null and o.canceled_at is null
           left join lateral (
             select os.totals from "order_summary" os
              where os.order_id = o.id and os.deleted_at is null
              order by os.version desc limit 1
           ) om on true`,
        params
      ),
      pg.raw(
        `with sessions as (
           select to_char(created_at at time zone 'Asia/Kolkata', 'YYYY-MM-DD') as day,
                  count(*)::int as sessions
             from "ai_session"
            where deleted_at is null and created_at >= ? and created_at <= ?
            group by 1
         ),
         events as (
           select to_char(created_at at time zone 'Asia/Kolkata', 'YYYY-MM-DD') as day,
                  count(distinct session_id) filter (where event_type = 'add_to_cart')::int as add_to_cart_sessions,
                  count(distinct session_id) filter (where event_type = 'purchase')::int as purchase_sessions,
                  count(distinct order_id) filter (where event_type = 'purchase' and order_id is not null)::int as attributed_orders
             from "ai_outcome_event"
            where created_at >= ? and created_at <= ?
            group by 1
         )
         select coalesce(s.day, e.day) as day,
                coalesce(s.sessions, 0)::int as sessions,
                coalesce(e.add_to_cart_sessions, 0)::int as add_to_cart_sessions,
                coalesce(e.purchase_sessions, 0)::int as purchase_sessions,
                coalesce(e.attributed_orders, 0)::int as attributed_orders
           from sessions s
           full outer join events e on e.day = s.day
          order by 1 asc`,
        [range.from, range.to, range.from, range.to]
      ),
      pg.raw(
        `select count(*)::int as orders,
                count(*) filter (where o.canceled_at is null)::int as net_orders,
                coalesce(sum(round(coalesce(
                  nullif(om.totals->>'original_order_total', '')::numeric,
                  nullif(om.totals->>'current_order_total', '')::numeric,
                  0
                ) * 100)::bigint) filter (where o.canceled_at is null), 0)::bigint as revenue_paise
           from "order" o
           left join lateral (
             select os.totals from "order_summary" os
              where os.order_id = o.id and os.deleted_at is null
              order by os.version desc limit 1
           ) om on true
          where o.deleted_at is null and o.is_draft_order = false
            and o.created_at >= ? and o.created_at <= ?`,
        params
      ),
    ]);

  const sessionsRow = rowsOf<any>(sessionRows)[0] ?? {};
  const orderRow = rowsOf<any>(outcomeOrderRows)[0] ?? {};
  const overall = rowsOf<any>(overallRows)[0] ?? {};
  const eventsByType = rowsOf<any>(eventRows).map((row) => ({
    event_type: String(row.event_type),
    events: int(row.events),
    sessions: int(row.sessions),
  }));
  const eventValue = (type: string) =>
    eventsByType.find((entry) => entry.event_type === type) ?? {
      event_type: type,
      events: 0,
      sessions: 0,
    };

  const sessions = int(sessionsRow.sessions);
  const addToCartSessions = eventValue("add_to_cart").sessions;
  const purchaseSessions = int(orderRow.purchase_sessions) || eventValue("purchase").sessions;
  const attributedOrders = int(orderRow.attributed_orders);
  const attributedRevenue = int(orderRow.attributed_revenue_paise);
  const overallOrders = int(overall.net_orders);
  const overallRevenue = int(overall.revenue_paise);

  return {
    period: isoDayRange(range.from, range.to),
    consults: {
      sessions,
      turns: int(sessionsRow.turns),
      fallback_sessions: int(sessionsRow.fallback_sessions),
      fallback_rate: rate(int(sessionsRow.fallback_sessions), sessions),
      estimated_cost_usd_micros: int(sessionsRow.cost_micros),
    },
    funnel: {
      consults: sessions,
      add_to_cart_sessions: addToCartSessions,
      purchase_sessions: purchaseSessions,
      add_to_cart_rate: rate(addToCartSessions, sessions),
      consult_to_purchase_rate: rate(purchaseSessions, sessions),
      cart_to_purchase_rate: rate(purchaseSessions, addToCartSessions),
    },
    attribution: {
      attributed_orders: attributedOrders,
      attributed_revenue_paise: attributedRevenue,
      all_orders: overallOrders,
      all_revenue_paise: overallRevenue,
      order_share: rate(attributedOrders, overallOrders),
      revenue_share: rate(attributedRevenue, overallRevenue),
      attributed_aov_paise:
        attributedOrders > 0 ? Math.round(attributedRevenue / attributedOrders) : 0,
    },
    events_by_type: eventsByType,
    daily: rowsOf<any>(dailyRows).map((row) => ({
      date: String(row.day),
      sessions: int(row.sessions),
      add_to_cart_sessions: int(row.add_to_cart_sessions),
      purchase_sessions: int(row.purchase_sessions),
      attributed_orders: int(row.attributed_orders),
    })),
  };
}

// ---------------------------------------------------------------------------
// CSV export (aggregate-only, no PII)
// ---------------------------------------------------------------------------

export type InsightsExportType = "sales" | "cod" | "funnel" | "ai-attribution";

function csvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  const text = String(value);
  if (/[",\r\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

function toCsv(rows: Array<Record<string, unknown>>, columns: string[]): string {
  const header = columns.join(",");
  const lines = rows.map((row) => columns.map((column) => csvCell(row[column])).join(","));
  return `${[header, ...lines].join("\n")}\n`;
}

export async function exportInsightsCsv(
  container: MedusaContainer,
  typeRaw: unknown,
  range: { from: Date; to: Date }
): Promise<{ type: InsightsExportType; filename: string; csv: string; row_count: number }> {
  const raw = String(typeRaw ?? "sales")
    .trim()
    .toLowerCase()
    .replace(/_/g, "-");
  let type: InsightsExportType;
  let csv: string;
  let rowCount: number;

  switch (raw) {
    case "sales":
    case "sales-daily": {
      type = "sales";
      const data = await getSalesInsights(container, range);
      const columns = [
        "date",
        "orders",
        "cancelled_orders",
        "revenue_paise",
        "prepaid_orders",
        "prepaid_revenue_paise",
        "cod_orders",
        "cod_revenue_paise",
        "aov_paise",
      ];
      csv = toCsv(data.daily as unknown as Array<Record<string, unknown>>, columns);
      rowCount = data.daily.length;
      break;
    }
    case "cod": {
      type = "cod";
      const data = await getCodInsights(container, range);
      const columns = [
        "date",
        "cod_orders",
        "delivered",
        "remittance_pending",
        "settled",
        "rto",
        "cancelled",
        "amount_due_paise",
      ];
      csv = toCsv(data.daily as unknown as Array<Record<string, unknown>>, columns);
      rowCount = data.daily.length;
      break;
    }
    case "funnel": {
      type = "funnel";
      const data = await getFunnelInsights(container, range);
      const columns = ["stage", "count", "available", "rate_from_previous", "rate_from_start"];
      const rows = data.stages.map((stage) => ({
        stage: stage.stage,
        count: stage.count ?? "",
        available: stage.available,
        rate_from_previous: stage.rate_from_previous ?? "",
        rate_from_start: stage.rate_from_start ?? "",
      }));
      csv = toCsv(rows, columns);
      rowCount = rows.length;
      break;
    }
    case "ai-attribution":
    case "ai-attribution-daily":
    case "ai": {
      type = "ai-attribution";
      const data = await getAiAttributionInsights(container, range);
      const columns = [
        "date",
        "sessions",
        "add_to_cart_sessions",
        "purchase_sessions",
        "attributed_orders",
      ];
      csv = toCsv(data.daily as unknown as Array<Record<string, unknown>>, columns);
      rowCount = data.daily.length;
      break;
    }
    default:
      throw new CheckoutError(
        "VALIDATION_ERROR",
        'type must be one of "sales", "cod", "funnel" or "ai-attribution".',
        { field: "type", value: raw }
      );
  }

  const stamp = new Date().toISOString().slice(0, 10);
  return {
    type,
    filename: `klarone-insights-${type}-${stamp}.csv`,
    csv,
    row_count: rowCount,
  };
}

export { num, int, rate };
