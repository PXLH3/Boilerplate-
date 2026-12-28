---
name: test-user
description: Creates a test account for a check, then deletes it with all its data. Use whenever a manual or browser check needs a signed-in user.
---

# Test user

If a check needs an account, create it yourself, in local or staging only.

1. Give it a unique email: `test-agent-<id>@example.com`.
2. Note everything you create with it: D1 rows, personal organization, R2 files, Stripe test mode customer.
3. When you finish, delete that account and that data, even if the test failed. Delete nothing else.
4. Check that they are gone and report anything left over.
