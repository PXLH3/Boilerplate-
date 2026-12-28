import { getTableConfig, type SQLiteTable } from "drizzle-orm/sqlite-core";

/**
 * Lists what would let the data of a SaaS table escape the export or the deletion of an account,
 * or clash with the boilerplate. Returns one sentence per problem.
 */
export function findTableProblems(table: SQLiteTable): string[] {
  const { name, foreignKeys } = getTableConfig(table);
  const links = foreignKeys.map((key) => {
    const { columns, foreignTable } = key.reference();
    return {
      column: columns[0]?.name,
      target: getTableConfig(foreignTable).name,
      onDelete: key.onDelete,
    };
  });
  const problems: string[] = [];
  if (!name.startsWith("saas_")) problems.push(`${name}: the name must start with saas_`);
  const isOwned = links.some(
    ({ column, target, onDelete }) =>
      column === "organization_id" && target === "organization" && onDelete === "cascade",
  );
  if (!isOwned) {
    problems.push(`${name}: organization_id must reference organization.id, onDelete "cascade"`);
  }
  for (const { column, target, onDelete } of links) {
    if (target === "user" && onDelete !== "cascade" && onDelete !== "set null") {
      problems.push(`${name}: ${column} would block the deletion of an account`);
    }
  }
  return problems;
}
