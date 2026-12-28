/**
 * Tables of this SaaS only. The common tables are in `src/schema`: never change them here.
 *
 * A table name starts with `saas_`, so that a table added later by the boilerplate cannot clash.
 * It has an `organization_id` that references `organization.id` with `onDelete: "cascade"`: its
 * rows are then exported and deleted with the account, without any other code. A test checks it.
 *
 * After a change: `pnpm --filter @repo/db generate:saas`.
 */
export {};
