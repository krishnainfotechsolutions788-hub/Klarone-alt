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
  usePrompt,
} from "@medusajs/ui";
import {
  STAFF_ROLES,
  STAFF_ROLE_LABELS,
  isStaffRole,
  type StaffRole,
} from "../lib/roles";
import {
  SpanCell,
  formatDateTime,
  hasPermission,
  type AccessMe,
} from "../components/shell";
import { adminErrorMessage, adminFetch } from "../lib/client";

interface StaffRow {
  user_id: string;
  email: string | null;
  role: string;
  display_name: string | null;
  is_active: boolean;
  invited_by: string | null;
  created_at: string;
  updated_at: string;
  deactivated_at: string | null;
}

interface InviteRow {
  id: string;
  email: string;
  role: string;
  expires_at: string;
  accepted_at: string | null;
  revoked_at: string | null;
  created_at: string;
}

function roleLabel(role: string): string {
  return isStaffRole(role) ? STAFF_ROLE_LABELS[role] : role;
}

function inviteStatus(invite: InviteRow): { label: string; color: "green" | "red" | "orange" | "grey" } {
  if (invite.accepted_at) return { label: "Accepted", color: "green" };
  if (invite.revoked_at) return { label: "Revoked", color: "red" };
  if (new Date(invite.expires_at).getTime() < Date.now()) return { label: "Expired", color: "orange" };
  return { label: "Pending", color: "grey" };
}

function idempotencyKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `invite-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export const StaffSection = ({ me }: { me: AccessMe }) => {
  const canManage = hasPermission(me, "staff.manage");
  const prompt = usePrompt();
  const [staff, setStaff] = useState<StaffRow[]>([]);
  const [invites, setInvites] = useState<InviteRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<StaffRole>("catalog_manager");
  const [inviting, setInviting] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setError(null);
    try {
      const [staffResult, inviteResult] = await Promise.all([
        adminFetch<{ staff: StaffRow[] }>("/admin/staff"),
        adminFetch<{ invites: InviteRow[] }>("/admin/staff/invites"),
      ]);
      setStaff(staffResult.staff ?? []);
      setInvites(inviteResult.invites ?? []);
    } catch (err) {
      setError(adminErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const submitInvite = async (event: FormEvent) => {
    event.preventDefault();
    if (inviting) return;
    const email = inviteEmail.trim().toLowerCase();
    if (!email) {
      toast.error("Enter an email address to invite.");
      return;
    }
    setInviting(true);
    setNotice(null);
    try {
      const result = await adminFetch<{ invite: InviteRow; email_sent: boolean }>(
        "/admin/staff/invites",
        {
          method: "POST",
          body: { email, role: inviteRole },
          headers: { "Idempotency-Key": idempotencyKey() },
        }
      );
      setInviteEmail("");
      setNotice(
        `Invite created for ${result.invite.email} (${roleLabel(result.invite.role)}). Email ${
          result.email_sent ? "dispatched" : "could not be dispatched"
        }.`
      );
      toast.success("Invite created");
      await refresh();
    } catch (err) {
      toast.error(adminErrorMessage(err));
    } finally {
      setInviting(false);
    }
  };

  const changeRole = async (member: StaffRow, nextRole: string) => {
    if (!isStaffRole(nextRole) || nextRole === member.role) return;
    setBusyKey(`role:${member.user_id}`);
    try {
      await adminFetch(`/admin/staff/${member.user_id}/role`, {
        method: "PATCH",
        body: { role: nextRole },
      });
      toast.success(`Role updated to ${roleLabel(nextRole)}`);
      await refresh();
    } catch (err) {
      toast.error(adminErrorMessage(err));
      await refresh();
    } finally {
      setBusyKey(null);
    }
  };

  const toggleActive = async (member: StaffRow) => {
    const deactivating = member.is_active;
    if (deactivating) {
      const confirmed = await prompt({
        title: `Deactivate ${member.email ?? member.user_id}?`,
        description:
          "Their admin sessions stop working immediately. You can reactivate the account later.",
        variant: "danger",
        confirmText: "Deactivate",
      });
      if (!confirmed) return;
    }
    setBusyKey(`active:${member.user_id}`);
    try {
      await adminFetch(
        `/admin/staff/${member.user_id}/${deactivating ? "deactivate" : "reactivate"}`,
        { method: "POST", body: {} }
      );
      toast.success(deactivating ? "Staff member deactivated" : "Staff member reactivated");
      await refresh();
    } catch (err) {
      toast.error(adminErrorMessage(err));
      await refresh();
    } finally {
      setBusyKey(null);
    }
  };

  const resendInvite = async (invite: InviteRow) => {
    setBusyKey(`resend:${invite.id}`);
    try {
      const result = await adminFetch<{ email_sent: boolean }>(
        `/admin/staff/invites/${invite.id}/resend`,
        { method: "POST", body: {} }
      );
      toast.success(result.email_sent ? "Invite re-sent" : "Invite refreshed");
      await refresh();
    } catch (err) {
      toast.error(adminErrorMessage(err));
      await refresh();
    } finally {
      setBusyKey(null);
    }
  };

  const revokeInvite = async (invite: InviteRow) => {
    const confirmed = await prompt({
      title: `Revoke invite for ${invite.email}?`,
      description: "The invite link will stop working. You can create a new invite later.",
      variant: "danger",
      confirmText: "Revoke invite",
    });
    if (!confirmed) return;
    setBusyKey(`revoke:${invite.id}`);
    try {
      await adminFetch(`/admin/staff/invites/${invite.id}`, {
        method: "DELETE",
      });
      toast.success("Invite revoked");
      await refresh();
    } catch (err) {
      toast.error(adminErrorMessage(err));
      await refresh();
    } finally {
      setBusyKey(null);
    }
  };

  if (loading) {
    return (
      <Container className="p-6">
        <Text size="small" className="text-ui-fg-subtle">
          Loading staff and invites...
        </Text>
      </Container>
    );
  }

  return (
    <div className="flex flex-col gap-y-4">
      {error ? (
        <Alert variant="error">
          <div className="flex items-center justify-between gap-3">
            <span>{error}</span>
            <Button size="small" variant="secondary" onClick={() => void refresh()}>
              Retry
            </Button>
          </div>
        </Alert>
      ) : null}
      {notice ? <Alert variant="success">{notice}</Alert> : null}

      {canManage ? (
        <Container className="p-0">
          <div className="flex flex-col gap-y-1 border-b border-ui-border-base px-6 py-4">
            <Heading level="h2">Invite staff</Heading>
            <Text size="small" className="text-ui-fg-subtle">
              An email with a single-use link is sent to the invitee. They set a password and then
              sign in to the admin.
            </Text>
          </div>
          <form className="flex flex-col gap-4 px-6 py-4" onSubmit={submitInvite}>
            <div className="grid gap-4 md:grid-cols-[2fr_1fr_auto] md:items-end">
              <div className="flex flex-col gap-y-2">
                <Label htmlFor="staff-invite-email" size="small" weight="plus">
                  Email
                </Label>
                <Input
                  id="staff-invite-email"
                  data-testid="staff-invite-email"
                  type="email"
                  placeholder="name@klarone.in"
                  value={inviteEmail}
                  onChange={(event) => setInviteEmail(event.target.value)}
                  autoComplete="off"
                />
              </div>
              <div className="flex flex-col gap-y-2">
                <Label size="small" weight="plus">
                  Role
                </Label>
                <Select value={inviteRole} onValueChange={(value) => setInviteRole(value as StaffRole)}>
                  <Select.Trigger data-testid="staff-invite-role" className="w-full">
                    <Select.Value placeholder="Select a role" />
                  </Select.Trigger>
                  <Select.Content>
                    {STAFF_ROLES.map((role) => (
                      <Select.Item key={role} value={role}>
                        {STAFF_ROLE_LABELS[role]}
                      </Select.Item>
                    ))}
                  </Select.Content>
                </Select>
              </div>
              <Button
                type="submit"
                size="base"
                isLoading={inviting}
                disabled={inviting}
                data-testid="staff-invite-submit"
              >
                Send invite
              </Button>
            </div>
          </form>
        </Container>
      ) : null}

      <Container className="p-0">
        <div className="flex flex-col gap-y-1 border-b border-ui-border-base px-6 py-4">
          <Heading level="h2">Staff</Heading>
          <Text size="small" className="text-ui-fg-subtle">
            {staff.length} account{staff.length === 1 ? "" : "s"}. Role changes take effect on the
            next request; deactivation blocks access immediately.
          </Text>
        </div>
        <div className="overflow-x-auto">
          <Table data-testid="staff-table">
            <Table.Header>
              <Table.Row>
                <Table.HeaderCell>Member</Table.HeaderCell>
                <Table.HeaderCell>Role</Table.HeaderCell>
                <Table.HeaderCell>Status</Table.HeaderCell>
                <Table.HeaderCell>Joined</Table.HeaderCell>
                <Table.HeaderCell className="text-right">Actions</Table.HeaderCell>
              </Table.Row>
            </Table.Header>
            <Table.Body>
              {staff.length === 0 ? (
                <Table.Row>
                  <SpanCell colSpan={5} className="py-6 text-center txt-small text-ui-fg-subtle">
                    No staff found.
                  </SpanCell>
                </Table.Row>
              ) : (
                staff.map((member) => {
                  const roleBusy = busyKey === `role:${member.user_id}`;
                  const activeBusy = busyKey === `active:${member.user_id}`;
                  const isSelf = member.user_id === me.user_id;
                  return (
                    <Table.Row key={member.user_id} data-testid="staff-row">
                      <Table.Cell>
                        <div className="flex flex-col">
                          <Text size="small" weight="plus">
                            {member.email ?? member.user_id}
                          </Text>
                          <Text size="xsmall" className="text-ui-fg-subtle">
                            {member.display_name ? `${member.display_name} · ` : ""}
                            {member.user_id}
                            {isSelf ? " · you" : ""}
                          </Text>
                        </div>
                      </Table.Cell>
                      <Table.Cell>
                        {canManage ? (
                          <Select
                            value={member.role}
                            onValueChange={(value) => void changeRole(member, value)}
                            disabled={roleBusy || activeBusy}
                          >
                            <Select.Trigger
                              className="w-[170px]"
                              data-testid={`staff-role-${member.email ?? member.user_id}`}
                            >
                              <Select.Value />
                            </Select.Trigger>
                            <Select.Content>
                              {STAFF_ROLES.map((role) => (
                                <Select.Item key={role} value={role}>
                                  {STAFF_ROLE_LABELS[role]}
                                </Select.Item>
                              ))}
                            </Select.Content>
                          </Select>
                        ) : (
                          <Badge size="small" color="purple">
                            {roleLabel(member.role)}
                          </Badge>
                        )}
                      </Table.Cell>
                      <Table.Cell>
                        <Badge size="small" color={member.is_active ? "green" : "red"}>
                          {member.is_active ? "Active" : "Deactivated"}
                        </Badge>
                      </Table.Cell>
                      <Table.Cell>
                        <Text size="small" className="text-ui-fg-subtle">
                          {formatDateTime(member.created_at)}
                        </Text>
                      </Table.Cell>
                      <Table.Cell className="text-right">
                        {canManage ? (
                          <Button
                            size="small"
                            variant={member.is_active ? "danger" : "secondary"}
                            disabled={activeBusy || roleBusy}
                            isLoading={activeBusy}
                            onClick={() => void toggleActive(member)}
                            data-testid={`staff-${member.is_active ? "deactivate" : "reactivate"}-${member.email ?? member.user_id}`}
                          >
                            {member.is_active ? "Deactivate" : "Reactivate"}
                          </Button>
                        ) : (
                          <Text size="small" className="text-ui-fg-subtle">
                            View only
                          </Text>
                        )}
                      </Table.Cell>
                    </Table.Row>
                  );
                })
              )}
            </Table.Body>
          </Table>
        </div>
      </Container>

      <Container className="p-0">
        <div className="flex flex-col gap-y-1 border-b border-ui-border-base px-6 py-4">
          <Heading level="h2">Invites</Heading>
          <Text size="small" className="text-ui-fg-subtle">
            Single-use links expire after 72 hours. Resending rotates the link.
          </Text>
        </div>
        <div className="overflow-x-auto">
          <Table data-testid="staff-invites-table">
            <Table.Header>
              <Table.Row>
                <Table.HeaderCell>Email</Table.HeaderCell>
                <Table.HeaderCell>Role</Table.HeaderCell>
                <Table.HeaderCell>Status</Table.HeaderCell>
                <Table.HeaderCell>Expires</Table.HeaderCell>
                <Table.HeaderCell>Created</Table.HeaderCell>
                <Table.HeaderCell className="text-right">Actions</Table.HeaderCell>
              </Table.Row>
            </Table.Header>
            <Table.Body>
              {invites.length === 0 ? (
                <Table.Row>
                  <SpanCell colSpan={6} className="py-6 text-center txt-small text-ui-fg-subtle">
                    No invites yet.
                  </SpanCell>
                </Table.Row>
              ) : (
                invites.map((invite) => {
                  const status = inviteStatus(invite);
                  const canResend = !invite.accepted_at && !invite.revoked_at;
                  const resendBusy = busyKey === `resend:${invite.id}`;
                  const revokeBusy = busyKey === `revoke:${invite.id}`;
                  return (
                    <Table.Row key={invite.id} data-testid="staff-invite-row">
                      <Table.Cell>
                        <Text size="small" weight="plus">
                          {invite.email}
                        </Text>
                      </Table.Cell>
                      <Table.Cell>{roleLabel(invite.role)}</Table.Cell>
                      <Table.Cell>
                        <Badge size="small" color={status.color}>
                          {status.label}
                        </Badge>
                      </Table.Cell>
                      <Table.Cell>
                        <Text size="small" className="text-ui-fg-subtle">
                          {formatDateTime(invite.expires_at)}
                        </Text>
                      </Table.Cell>
                      <Table.Cell>
                        <Text size="small" className="text-ui-fg-subtle">
                          {formatDateTime(invite.created_at)}
                        </Text>
                      </Table.Cell>
                      <Table.Cell className="text-right">
                        {canManage && canResend ? (
                          <div className="flex justify-end gap-2">
                            <Button
                              size="small"
                              variant="secondary"
                              isLoading={resendBusy}
                              disabled={resendBusy || revokeBusy}
                              onClick={() => void resendInvite(invite)}
                              data-testid="staff-invite-resend"
                            >
                              Resend
                            </Button>
                            <Button
                              size="small"
                              variant="danger"
                              isLoading={revokeBusy}
                              disabled={resendBusy || revokeBusy}
                              onClick={() => void revokeInvite(invite)}
                              data-testid="staff-invite-revoke"
                            >
                              Revoke
                            </Button>
                          </div>
                        ) : (
                          <Text size="small" className="text-ui-fg-subtle">
                            -
                          </Text>
                        )}
                      </Table.Cell>
                    </Table.Row>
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
