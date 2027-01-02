import { Badge, Button, Container, Heading, Text } from "@medusajs/ui";
import {
  type AccessMe,
  type SectionDefinition,
  type SectionKey,
} from "../components/shell";

export const OverviewSection = ({
  me,
  sections,
  allSections,
  onNavigate,
}: {
  me: AccessMe;
  sections: SectionDefinition[];
  allSections: SectionDefinition[];
  onNavigate: (key: SectionKey) => void;
}) => {
  const hidden = allSections.filter(
    (section) => !sections.some((visible) => visible.key === section.key)
  );

  return (
    <div className="flex flex-col gap-y-4">
      <Container className="p-0">
        <div className="flex flex-col gap-y-1 border-b border-ui-border-base px-6 py-4">
          <Heading level="h2">Welcome{me.display_name ? `, ${me.display_name}` : ""}</Heading>
          <Text size="small" className="text-ui-fg-subtle">
            You are signed in as <strong>{me.role_label}</strong>. The sections below are the areas
            your role can access. Everything else is hidden and denied by the server.
          </Text>
        </div>
        <div className="grid gap-3 px-6 py-4 md:grid-cols-2 lg:grid-cols-3">
          {sections
            .filter((section) => section.key !== "overview")
            .map((section) => (
              <div
                key={section.key}
                className="flex flex-col justify-between gap-y-3 rounded-md border border-ui-border-base p-4"
                data-testid={`klarone-overview-card-${section.key}`}
              >
                <div className="flex flex-col gap-y-1">
                  <Text size="small" weight="plus">
                    {section.label}
                  </Text>
                  <Text size="xsmall" className="text-ui-fg-subtle">
                    {section.description}
                  </Text>
                </div>
                <div>
                  <Button
                    size="small"
                    variant="secondary"
                    onClick={() => onNavigate(section.key)}
                  >
                    Open {section.label}
                  </Button>
                </div>
              </div>
            ))}
        </div>
      </Container>

      <Container className="p-0">
        <div className="flex flex-col gap-y-1 border-b border-ui-border-base px-6 py-4">
          <Heading level="h2">Your permissions</Heading>
          <Text size="small" className="text-ui-fg-subtle">
            {me.role_label} grants {me.permissions.length} permission
            {me.permissions.length === 1 ? "" : "s"}.
          </Text>
        </div>
        <div className="flex flex-wrap gap-1 px-6 py-4" data-testid="klarone-permission-list">
          {me.permissions.length === 0 ? (
            <Text size="small" className="text-ui-fg-subtle">
              No permissions assigned.
            </Text>
          ) : (
            [...me.permissions].sort().map((permission) => (
              <Badge key={permission} size="2xsmall" color="grey">
                {permission}
              </Badge>
            ))
          )}
        </div>
        {hidden.length > 0 ? (
          <div className="border-t border-ui-border-base px-6 py-4">
            <Text size="small" className="text-ui-fg-subtle">
              Not available to your role: {hidden.map((section) => section.label).join(", ")}.
            </Text>
          </div>
        ) : null}
      </Container>
    </div>
  );
};
