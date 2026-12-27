import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { organization, user } from "./auth.ts";
import { createdAt, id } from "./columns.ts";

/** Metadata of a file. Its content is in R2 under `<organizationId>/<id>`. */
export const file = sqliteTable(
  "file",
  {
    id: id(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    /** Empty once the account of the uploader is deleted. */
    uploadedBy: text("uploaded_by").references(() => user.id, { onDelete: "set null" }),
    name: text("name").notNull(),
    contentType: text("content_type").notNull(),
    size: integer("size").notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    index("file_organization_id_idx").on(table.organizationId, table.createdAt),
    index("file_uploaded_by_idx").on(table.uploadedBy),
  ],
);
