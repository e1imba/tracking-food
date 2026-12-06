# MCP integration policy

Integrations are optional and added incrementally. Prefer GitHub integration for issues and PRs; Playwright for UI tests with synthetic data; Context7 for library documentation if the provider and permissions are verified; Figma only once there is a design. Verify tool availability in the active session.

## Neon MCP

- Identify the TrackerFood project, branch and database before querying. Use development by default. Inspect production only when the owner explicitly authorizes the target and scope for the task.
- Use schema tools such as `get_database_tables` and `describe_table_schema`. If unavailable, use read-only catalog queries against `information_schema` or `pg_catalog` on the confirmed database.
- During refinement, query application data only when it resolves a material ticket question. Use a scoped `SELECT` with explicit columns and filters, preferably a count or aggregate. Scope production journal queries to the approved account and minimize date range and returned records. Keep raw private data out of tickets, PRs, specs and fixtures.
- During implementation, limit Neon MCP to schema metadata. Use repository migrations and synthetic fixtures to verify behavior.
- Use the connected MCP with least-privilege access. Keep credentials out of prompts and files. Run migrations through Drizzle and the established deployment workflow. Database writes are outside this inspection workflow.
