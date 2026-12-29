import { getPlan, type PlanId, plans } from "@repo/config/plans";
import { m } from "@repo/i18n/messages";
import { Button, buttonVariants } from "@repo/ui/button";
import { Card, CardTitle } from "@repo/ui/card";
import { Input, Select } from "@repo/ui/input";
import { Table, Td, Th } from "@repo/ui/table";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { Link } from "react-router";
import { ErrorAlert } from "../components/ErrorAlert.tsx";
import { Field } from "../components/Field.tsx";
import {
  DeleteOrganization,
  LeaveOrganization,
  OrganizationName,
} from "../components/OrganizationActions.tsx";
import { Loaded, Page } from "../components/Page.tsx";
import { isManager, isOwner, useAccount, useOrganizations } from "../hooks/use-account.ts";
import { authClient, callAuth } from "../lib/auth.ts";
import { readForm } from "../lib/form.ts";
import { createRandomId } from "../lib/random.ts";

const roles = ["member", "admin", "owner"] as const;
type Role = (typeof roles)[number];
const roleNames: Record<Role, () => string> = {
  member: m.role_member,
  admin: m.role_admin,
  owner: m.role_owner,
};

/** Reads a role from a field, with the weakest one as a fallback. */
function toRole(value: string): Role {
  return roles.find((role) => role === value) ?? "member";
}

/** Members and invitations of the active organization. Better Auth checks every right. */
export function TeamPage() {
  const account = useAccount();
  return (
    <Page title={m.team_title()}>
      <Loaded query={account}>
        {({ user, organization, plan }) => (
          <Team
            userId={user.id}
            organizationId={organization.id}
            role={organization.role}
            plan={plan}
          />
        )}
      </Loaded>
    </Page>
  );
}

interface TeamProps {
  userId: string;
  /**
   * Sent with every request. The session of Better Auth can still name an organization that the
   * user left, or another one chosen in another tab.
   */
  organizationId: string;
  role: string;
  plan: PlanId;
}

/** Cards of the page, once the active organization is known. */
function Team({ userId, organizationId, role, plan }: TeamProps) {
  const queryClient = useQueryClient();
  const organizations = useOrganizations();
  const team = useQuery({
    queryKey: ["team", organizationId],
    queryFn: () =>
      callAuth(authClient.organization.getFullOrganization({ query: { organizationId } })),
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["team"] });

  const invite = useMutation({
    mutationFn: (values: { email: string; role: Role }) =>
      callAuth(authClient.organization.inviteMember({ ...values, organizationId })),
    onSuccess: refresh,
  });
  const cancelInvitation = useMutation({
    mutationFn: (invitationId: string) =>
      callAuth(authClient.organization.cancelInvitation({ invitationId })),
    onSuccess: refresh,
  });
  const changeRole = useMutation({
    mutationFn: (values: { memberId: string; role: Role }) =>
      callAuth(authClient.organization.updateMemberRole({ ...values, organizationId })),
    onSuccess: refresh,
  });
  const removeMember = useMutation({
    mutationFn: (memberIdOrEmail: string) =>
      callAuth(authClient.organization.removeMember({ memberIdOrEmail, organizationId })),
    onSuccess: refresh,
  });

  const canManage = isManager(role);

  return (
    <>
      <ErrorAlert error={cancelInvitation.error ?? changeRole.error ?? removeMember.error} />
      <Loaded query={team}>
        {({ name, members, invitations }) => (
          <>
            <Card>
              <OrganizationName id={organizationId} name={name} canRename={canManage} />
              <Table>
                <thead>
                  <tr>
                    <Th>{m.team_members()}</Th>
                    <Th>{m.team_role()}</Th>
                    <Th />
                  </tr>
                </thead>
                <tbody>
                  {members.map((member) => (
                    <tr key={member.id}>
                      <Td label={m.team_members()}>
                        {member.user.name}
                        <span className="block text-muted-foreground">{member.user.email}</span>
                      </Td>
                      <Td label={m.team_role()}>
                        {canManage && member.userId !== userId ? (
                          <Select
                            aria-label={m.team_role()}
                            className="w-auto"
                            value={toRole(member.role)}
                            disabled={changeRole.isPending}
                            onChange={(event) =>
                              changeRole.mutate({
                                memberId: member.id,
                                role: toRole(event.target.value),
                              })
                            }
                          >
                            {roles.map((role) => (
                              <option key={role} value={role}>
                                {roleNames[role]()}
                              </option>
                            ))}
                          </Select>
                        ) : (
                          roleNames[toRole(member.role)]()
                        )}
                      </Td>
                      <Td className="text-right">
                        {canManage && member.userId !== userId && (
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={removeMember.isPending}
                            onClick={() => removeMember.mutate(member.id)}
                          >
                            {m.team_remove()}
                          </Button>
                        )}
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </Card>
            {canManage && (
              <Card>
                <CardTitle>{m.team_invite()}</CardTitle>
                <Places used={members.length + pending(invitations).length} plan={plan}>
                  <form
                    className="space-y-4"
                    onSubmit={(event) => {
                      const read = readForm(event);
                      invite.mutate({ email: read("email"), role: toRole(read("role")) });
                      event.currentTarget.reset();
                    }}
                  >
                    <Field label={m.common_email()}>
                      <Input name="email" type="email" required />
                    </Field>
                    <Field label={m.team_role()}>
                      <Select name="role">
                        <option value="member">{m.role_member()}</option>
                        <option value="admin">{m.role_admin()}</option>
                      </Select>
                    </Field>
                    <ErrorAlert error={invite.error} />
                    <Button type="submit" disabled={invite.isPending}>
                      {m.team_invite_submit()}
                    </Button>
                  </form>
                </Places>
                <PendingInvitations
                  invitations={pending(invitations)}
                  onCancel={(id) => cancelInvitation.mutate(id)}
                />
              </Card>
            )}
            <CreateOrganization />
            <div className="flex flex-wrap items-start gap-2">
              {members.length > 1 && (
                <LeaveOrganization
                  id={organizationId}
                  name={name}
                  isOnlyOwner={
                    isOwner(role) && members.filter((member) => isOwner(member.role)).length === 1
                  }
                />
              )}
              {/* The only organization goes away with the account, from the settings. */}
              {isOwner(role) && (organizations.data?.length ?? 0) > 1 && (
                <DeleteOrganization id={organizationId} name={name} />
              )}
            </div>
          </>
        )}
      </Loaded>
    </>
  );
}

/** Keeps the invitations that can still be accepted. The others take no place. */
function pending<T extends { status: string; expiresAt: Date }>(invitations: T[]): T[] {
  return invitations.filter(
    ({ status, expiresAt }) => status === "pending" && new Date(expiresAt) > new Date(),
  );
}

interface PlacesProps {
  used: number;
  plan: PlanId;
  /** Form that invites someone, hidden when the plan is full. */
  children: ReactNode;
}

/** Tells how many places the plan has left, and how to get more when there are none. */
function Places({ used, plan, children }: PlacesProps) {
  const limit = getPlan(plan).limits.members;
  const canUpgrade = plans.some(({ limits }) => limits.members > limit);
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">{m.team_places({ used, limit })}</p>
      {used < limit && children}
      {used >= limit && (
        <p className="text-sm">{canUpgrade ? m.team_full_upgrade() : m.team_full_remove()}</p>
      )}
      {used >= limit && canUpgrade && (
        <Link className={buttonVariants()} to="/billing">
          {m.team_see_plans()}
        </Link>
      )}
    </div>
  );
}

interface PendingInvitationsProps {
  invitations: { id: string; email: string }[];
  onCancel: (id: string) => void;
}

/** Invitations that nobody answered yet. Shows nothing when there is none. */
function PendingInvitations({ invitations, onCancel }: PendingInvitationsProps) {
  if (invitations.length === 0) return null;
  return (
    <div className="mt-6">
      <h3 className="mb-2 font-medium">{m.team_invitations()}</h3>
      <ul className="divide-y text-sm">
        {invitations.map(({ id, email }) => (
          <li key={id} className="flex items-center justify-between py-2">
            {email}
            <Button variant="ghost" size="sm" onClick={() => onCancel(id)}>
              {m.common_cancel()}
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Creates another organization and makes it the active one. */
function CreateOrganization() {
  const create = useMutation({
    mutationFn: (name: string) =>
      // The slug is never shown, so a random one avoids a conflict between two names.
      callAuth(authClient.organization.create({ name, slug: createRandomId() })),
    onSuccess: () => window.location.assign("/team"),
  });
  return (
    <Card>
      <CardTitle>{m.team_create()}</CardTitle>
      <form className="space-y-4" onSubmit={(event) => create.mutate(readForm(event)("name"))}>
        <Field label={m.common_name()}>
          <Input name="name" maxLength={100} required />
        </Field>
        <ErrorAlert error={create.error} />
        <Button type="submit" variant="outline" disabled={create.isPending}>
          {m.team_create_submit()}
        </Button>
      </form>
    </Card>
  );
}
