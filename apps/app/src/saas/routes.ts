import { createRouter } from "../server/lib/router.ts";

/**
 * API of this SaaS only, under `/api/saas`: its business rules and its calls to other services.
 * Each private route uses `requireSession` and `requireMember`, and filters on the organization
 * of the session, like `server/routes/files.ts`.
 */
export const saasRoutes = createRouter();
