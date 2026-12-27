---
name: merge-audit
description: Performance and security audit of a branch. Use before every merge, or when asked to audit performance or security.
---

# Performance and security audit

CI already runs Lighthouse and `pnpm audit`. Do the rest yourself, on what the branch changes. A vulnerability or a regression blocks the merge: fix it, or report it and wait for an answer.

## Performance

Measure before and after under the same conditions, never in production, and give both numbers.

- Public page: Lighthouse mobile, LCP under 2.5 s and CLS under 0.1.
- SQL query: `EXPLAIN QUERY PLAN`, with no full scan of a table that grows.
- API: response time of the affected routes. Front end: bundle size.

## Security

- A user can neither read nor change another organization's data. A test proves it for every private route you touch.
- Roles are checked on the server, not just hidden in the interface.
- Inputs are validated, there is no SQL injection or XSS, and webhook signatures are verified.
- `pnpm audit`: no new high or critical vulnerability.

A check that needs an account uses the `test-user` skill.
