import { createRoute, z } from "@hono/zod-openapi";
import { features } from "@repo/config/features";
import { getPlan } from "@repo/config/plans";
import { file } from "@repo/db/schema";
import { and, desc, eq, sum } from "drizzle-orm";
import { getActivePlan } from "../lib/access.ts";
import { isImageAllowed } from "../lib/ai.ts";
import { ApiError } from "../lib/errors.ts";
import { requireFreeUse } from "../lib/free-use.ts";
import { detectImageType } from "../lib/images.ts";
import { recordActivation } from "../lib/metrics.ts";
import { createRouter, dateSchema, errorResponses, json, okSchema } from "../lib/router.ts";
import { getFileKey } from "../lib/storage.ts";
import { isManager, requireMember, requireSession } from "../middleware/auth.ts";

/** The Worker reads the whole file in memory to check it, so this stays far below its 128 MB. */
const maxFileBytes = 10 * 1024 * 1024;

const fileSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    contentType: z.string(),
    size: z.number().int(),
    createdAt: dateSchema,
    canDelete: z.boolean(),
  })
  .openapi("File");

const idParam = z.object({ id: z.string() });

/** Files of the active organization, stored in R2. */
export const fileRoutes = createRouter()
  .openapi(
    createRoute({
      method: "get",
      path: "/",
      summary: "List the latest files and the storage used",
      middleware: [requireSession, requireMember] as const,
      responses: {
        200: json(
          z.object({
            files: z.array(fileSchema),
            usedBytes: z.number().int(),
            limitBytes: z.number().int(),
          }),
          "Up to 100 files, newest first",
        ),
        ...errorResponses,
      },
    }),
    async (c) => {
      const { db, user, membership } = c.var;
      const { organizationId, role } = membership;
      const [plan, files, [usage]] = await Promise.all([
        getActivePlan(db, organizationId),
        db
          .select()
          .from(file)
          .where(eq(file.organizationId, organizationId))
          .orderBy(desc(file.createdAt))
          .limit(100),
        db
          .select({ total: sum(file.size).mapWith(Number) })
          .from(file)
          .where(eq(file.organizationId, organizationId)),
      ]);
      return c.json(
        {
          files: files.map(({ id, name, contentType, size, createdAt, uploadedBy }) => ({
            id,
            name,
            contentType,
            size,
            createdAt: createdAt.toISOString(),
            canDelete: uploadedBy === user.id || isManager(role),
          })),
          usedBytes: usage?.total ?? 0,
          limitBytes: getPlan(plan).limits.storageBytes,
        },
        200,
      );
    },
  )
  .openapi(
    createRoute({
      method: "post",
      path: "/",
      summary: "Upload a file of 10 MB at most",
      middleware: [requireSession, requireMember] as const,
      request: {
        body: {
          required: true,
          content: {
            "multipart/form-data": {
              schema: z.object({
                file: z.instanceof(File).openapi({ type: "string", format: "binary" }),
              }),
            },
          },
        },
      },
      responses: {
        201: json(z.object({ id: z.string() }), "The file is stored"),
        ...errorResponses,
      },
    }),
    async (c) => {
      const { db, user } = c.var;
      const { organizationId } = c.var.membership;
      const upload = c.req.valid("form").file;
      if (upload.size > maxFileBytes) throw new ApiError(413, "file.too_large");

      const [plan, [usage]] = await Promise.all([
        getActivePlan(db, organizationId),
        db
          .select({ total: sum(file.size).mapWith(Number) })
          .from(file)
          .where(eq(file.organizationId, organizationId)),
      ]);
      if ((usage?.total ?? 0) + upload.size > getPlan(plan).limits.storageBytes) {
        throw new ApiError(403, "file.quota_exceeded");
      }
      await requireFreeUse(c, plan);
      if (features.imageCheck) await requireAllowedImage(c.env, upload);

      const id = crypto.randomUUID();
      const key = getFileKey(organizationId, id);
      await c.env.FILES.put(key, upload.stream());
      try {
        await db.insert(file).values({
          id,
          organizationId,
          uploadedBy: user.id,
          name: upload.name.slice(0, 255) || id,
          contentType: upload.type || "application/octet-stream",
          size: upload.size,
        });
      } catch (error) {
        // Without its row, the content could never be found or deleted again.
        await c.env.FILES.delete(key);
        throw error;
      }
      await recordActivation(db, organizationId, "file.uploaded");
      return c.json({ id }, 201);
    },
  )
  .openapi(
    createRoute({
      method: "get",
      path: "/{id}/content",
      summary: "Download a file",
      middleware: [requireSession, requireMember] as const,
      request: { params: idParam },
      responses: {
        200: {
          description: "Content of the file, always as an attachment",
          content: {
            "application/octet-stream": {
              schema: z.string().openapi({ type: "string", format: "binary" }),
            },
          },
        },
        ...errorResponses,
      },
    }),
    async (c) => {
      const { organizationId } = c.var.membership;
      const row = await findFile(c.var.db, organizationId, c.req.valid("param").id);
      const object = await c.env.FILES.get(getFileKey(organizationId, row.id));
      if (!object) throw new ApiError(404, "not_found");
      // Never displayed inline: an uploaded HTML page would run with the session of the reader.
      return new Response(object.body, {
        headers: {
          "content-type": "application/octet-stream",
          "content-length": String(object.size),
          "content-disposition": `attachment; filename*=UTF-8''${encodeFileName(row.name)}`,
          "cache-control": "private, no-store",
        },
      });
    },
  )
  .openapi(
    createRoute({
      method: "delete",
      path: "/{id}",
      summary: "Delete a file. Reserved to its author and to the managers of the organization",
      middleware: [requireSession, requireMember] as const,
      request: { params: idParam },
      responses: { 200: json(okSchema, "The file is deleted"), ...errorResponses },
    }),
    async (c) => {
      const { db, user } = c.var;
      const { organizationId, role } = c.var.membership;
      const row = await findFile(db, organizationId, c.req.valid("param").id);
      if (row.uploadedBy !== user.id && !isManager(role)) throw new ApiError(403, "auth.forbidden");
      await c.env.FILES.delete(getFileKey(organizationId, row.id));
      await db.delete(file).where(eq(file.id, row.id));
      return c.json({ ok: true as const }, 200);
    },
  );

/**
 * Refuses a forbidden image, and one in a format that the AI cannot read. Without an answer of the
 * AI, the image is refused too. Any other kind of file passes.
 */
async function requireAllowedImage(env: Env, upload: File): Promise<void> {
  const content = await upload.arrayBuffer();
  const type = detectImageType(content);
  if (!type) {
    if (upload.type.startsWith("image/")) throw new ApiError(400, "file.unsupported_image");
    return;
  }
  const isAllowed = await isImageAllowed(env, { content, type }).catch((error: unknown) => {
    console.error(error);
    throw new ApiError(503, "file.check_unavailable");
  });
  if (!isAllowed) throw new ApiError(400, "file.forbidden_image");
}

/** Finds a file of an organization, or throws `not_found`, even when another one owns it. */
async function findFile(
  db: Parameters<typeof getActivePlan>[0],
  organizationId: string,
  id: string,
) {
  const [row] = await db
    .select()
    .from(file)
    .where(and(eq(file.id, id), eq(file.organizationId, organizationId)));
  if (!row) throw new ApiError(404, "not_found");
  return row;
}

/** Encodes a file name for the `filename*` form of the header (RFC 5987). */
function encodeFileName(name: string): string {
  return encodeURIComponent(name.toWellFormed()).replace(
    /['()*]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}
