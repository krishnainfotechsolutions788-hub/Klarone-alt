import { useCallback, useEffect, useState, type ReactNode } from "react";
import {
  Badge,
  Button,
  Container,
  Heading,
  Skeleton,
  Table,
  Text,
} from "@medusajs/ui";
import { adminErrorMessage, adminFetch } from "../lib/client";

export interface AccessMe {
  user_id: string;
  role: string;
  role_label: string;
  display_name: string | null;
  permissions: string[];
}

export type SectionKey = "overview" | "staff" | "audit" | "catalog" | "search" | "insights";

export interface SectionDefinition {
  key: SectionKey;
  label: string;
  description: string;
  permission: string | null;
}

export const KLARONE_SECTIONS: SectionDefinition[] = [
  {
    key: "overview",
    label: "Overview",
    description: "Your role, permissions and the areas available to you.",
    permission: null,
  },
  {
    key: "staff",
    label: "Staff & Roles",
    description: "Invite staff, assign roles, deactivate accounts and manage pending invites.",
    permission: "staff.read",
  },
  {
    key: "audit",
    label: "Audit Log",
    description: "Append-only trail of privileged admin actions.",
    permission: "audit.read",
  },
  {
    key: "catalog",
    label: "Catalog Quality",
    description: "Find products missing specs, images or enrichment, and re-run enrichment.",
    permission: "catalog.read",
  },
  {
    key: "search",
    label: "Search Insights",
    description: "Top searches, zero-result queries and synonym management.",
    permission: "search.insights.read",
  },
  {
    key: "insights",
    label: "Insights",
    description: "Sales, COD/RTO and funnel summaries for the storefront.",
    permission: "insights.read",
  },
];

export function visibleSections(me: AccessMe): SectionDefinition[] {
  return KLARONE_SECTIONS.filter(
    (section) => !section.permission || me.permissions.includes(section.permission)
  );
}

export function hasPermission(me: AccessMe, permission: string): boolean {
  return me.permissions.includes(permission);
}

export function useAccessMe() {
  const [me, setMe] = useState<AccessMe | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const next = await adminFetch<AccessMe>("/admin/access/me");
      setMe(next);
    } catch (err) {
      setMe(null);
      setError(adminErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    adminFetch<AccessMe>("/admin/access/me")
      .then((next) => {
        if (!active) return;
        setMe(next);
        setError(null);
      })
      .catch((err) => {
        if (!active) return;
        setMe(null);
        setError(adminErrorMessage(err));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return { me, loading, error, reload };
}

export function formatDateTime(value: unknown): string {
  if (!value) return "-";
  const date = new Date(String(value));
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Kolkata",
  });
}

export function formatPaise(value: unknown): string {
  const numeric = Number(value) || 0;
  return `Rs. ${(numeric / 100).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function SpanCell({
  colSpan,
  className,
  children,
}: {
  colSpan: number;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Table.Cell className={className} {...({ colSpan } as Record<string, unknown>)}>
      {children}
    </Table.Cell>
  );
}

export function LoadingPanel() {
  return (
    <Container className="p-6">
      <div className="flex flex-col gap-y-3">
        <Skeleton className="h-6 w-40" />
        <Skeleton className="h-4 w-72" />
        <Skeleton className="h-24 w-full" />
      </div>
    </Container>
  );
}

export function ErrorPanel({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <Container className="p-6">
      <div className="flex flex-col gap-y-3">
        <Heading level="h2">Could not load this view</Heading>
        <Text size="small" className="text-ui-fg-subtle">
          {message}
        </Text>
        {onRetry ? (
          <div>
            <Button size="small" variant="secondary" onClick={onRetry}>
              Retry
            </Button>
          </div>
        ) : null}
      </div>
    </Container>
  );
}

export function AccessDeniedPanel({ section }: { section: string }) {
  return (
    <Container className="p-6">
      <div className="flex flex-col gap-y-2">
        <Heading level="h2">Access restricted</Heading>
        <Text size="small" className="text-ui-fg-subtle">
          Your role does not include access to {section}. Ask a Super Admin if you need it.
        </Text>
      </div>
    </Container>
  );
}

export const KlaroneAdminShell = ({
  me,
  active,
  sections,
  onSelect,
  children,
}: {
  me: AccessMe;
  active: SectionKey;
  sections: SectionDefinition[];
  onSelect: (key: SectionKey) => void;
  children: ReactNode;
}) => {
  return (
    <div className="flex flex-col gap-y-4 p-4" data-testid="klarone-admin-shell">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-y-1">
          <Heading level="h1">Klarone Admin</Heading>
          <Text size="small" className="text-ui-fg-subtle">
            {me.display_name || me.role_label} &middot; {me.role_label}
          </Text>
        </div>
        <div className="flex items-center gap-x-2">
          <Badge size="small" color="purple" data-testid="klarone-admin-role">
            {me.role_label}
          </Badge>
          <Text size="xsmall" className="text-ui-fg-subtle">
            {me.permissions.length} permissions
          </Text>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-ui-border-base pb-3" role="tablist" aria-label="Klarone admin sections">
        {sections.map((section) => (
          <Button
            key={section.key}
            type="button"
            size="small"
            variant={active === section.key ? "primary" : "secondary"}
            onClick={() => onSelect(section.key)}
            data-testid={`klarone-nav-${section.key}`}
            role="tab"
            aria-selected={active === section.key}
          >
            {section.label}
          </Button>
        ))}
      </div>

      <div role="tabpanel" data-testid={`klarone-section-${active}`}>
        {children}
      </div>
    </div>
  );
};
