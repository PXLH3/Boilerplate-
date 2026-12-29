---

summary: Owner of all business data: personal organization at signup, roles, invitations and number of members per plan.
features: teams
routes: /api/organization
tables: organization, member, invitation
code: apps/app/src/server/middleware/auth.ts, apps/app/src/server/routes/organization.ts, apps/app/src/client/routes/team.tsx, apps/app/src/client/routes/accept-invitation.tsx, apps/app/src/client/components/OrganizationActions.tsx, apps/app/src/client/components/OrganizationSelect.tsx
---

# Organizations and teams

All business data carries an `organizationId`, and every query filters on the one of the session, never on one sent by the browser. `requireMember` reads the role from the database at each request, so a removed member loses access at once.

- A signup creates a personal organization named `personal-<user ID>`. A user who later belongs to none gets a new one, under an ID never used before.
- Roles: `owner`, `admin` and `member`. `requireManager` lets the first two in, and `isOwner` only the first.
- The plan sets how many people an organization can have. A pending invitation takes a place. When a plan gets smaller nobody is removed: only new people are refused.
- A manager renames the organization, a member leaves it, except its only owner. An owner deletes it with their password: payments first, then files, then rows, for all its members. The only organization of a user is deleted with their account.

## Settings

- `features.teams` shows the team page and opens the invitations. Off, the data stays the same: each user has their personal organization.
- `limits.members` of each plan in `plans.ts`, 100 at most.

## Limits

- No custom role or permission, and no activity log for the customers.
- Nothing limits how many organizations a user creates. See [Free plan, once per person](./free-plan.md) for what they cost.
