import { useEffect, useMemo, useState } from "react";
import { defineRouteConfig } from "@medusajs/admin-sdk";
import { Users } from "@medusajs/icons";
import { Button, Container, Heading, Text } from "@medusajs/ui";
import {
  AccessDeniedPanel,
  ErrorPanel,
  KLARONE_SECTIONS,
  KlaroneAdminShell,
  LoadingPanel,
  useAccessMe,
  visibleSections,
  type SectionKey,
} from "../../components/shell";
import { AuditSection } from "../../sections/audit-section";
import { CatalogSection } from "../../sections/catalog-section";
import { InsightsSection } from "../../sections/insights-section";
import { OverviewSection } from "../../sections/overview-section";
import { SearchSection } from "../../sections/search-section";
import { StaffSection } from "../../sections/staff-section";

const SECTION_KEYS: SectionKey[] = KLARONE_SECTIONS.map((section) => section.key);

function initialSection(): SectionKey {
  if (typeof window === "undefined") return "overview";
  const requested = new URLSearchParams(window.location.search).get("section");
  return requested && (SECTION_KEYS as string[]).includes(requested)
    ? (requested as SectionKey)
    : "overview";
}

const KlaronePage = () => {
  const { me, loading, error, reload } = useAccessMe();
  const [active, setActive] = useState<SectionKey>(() => initialSection());

  const sections = useMemo(() => (me ? visibleSections(me) : []), [me]);

  useEffect(() => {
    if (!me) return;
    if (!sections.some((section) => section.key === active)) {
      setActive("overview");
    }
  }, [me, sections, active]);

  if (loading) {
    return (
      <div className="p-4">
        <LoadingPanel />
      </div>
    );
  }

  if (error || !me) {
    return (
      <div className="p-4">
        <ErrorPanel
          message={error ?? "Could not determine your admin permissions."}
          onRetry={() => void reload()}
        />
      </div>
    );
  }

  const allowed = sections.some((section) => section.key === active);
  const activeSection = sections.find((section) => section.key === active);

  const renderSection = () => {
    if (!allowed) {
      return (
        <Container className="p-6">
          <div className="flex flex-col gap-y-3">
            <Heading level="h2">Access restricted</Heading>
            <Text size="small" className="text-ui-fg-subtle">
              Your role does not include access to this section.
            </Text>
            <div>
              <Button size="small" variant="secondary" onClick={() => setActive("overview")}>
                Back to overview
              </Button>
            </div>
          </div>
        </Container>
      );
    }
    switch (active) {
      case "overview":
        return (
          <OverviewSection
            me={me}
            sections={sections}
            allSections={KLARONE_SECTIONS}
            onNavigate={setActive}
          />
        );
      case "staff":
        return <StaffSection me={me} />;
      case "audit":
        return <AuditSection />;
      case "catalog":
        return <CatalogSection me={me} />;
      case "search":
        return <SearchSection me={me} />;
      case "insights":
        return <InsightsSection me={me} />;
      default:
        return <AccessDeniedPanel section={active} />;
    }
  };

  return (
    <KlaroneAdminShell
      me={me}
      active={active}
      sections={sections}
      onSelect={setActive}
    >
      {activeSection ? (
        renderSection()
      ) : (
        <AccessDeniedPanel section={active} />
      )}
    </KlaroneAdminShell>
  );
};

export const config = defineRouteConfig({
  label: "Klarone",
  icon: Users,
  rank: 50,
});

export default KlaronePage;
