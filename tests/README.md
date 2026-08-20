# Cross-Module Tests

`postgres-integration.test.mjs` creates an isolated `auto_r_test` database, verifies that
projects and evidence survive a fresh Node process, confirms that the database rejects
evidence updates, and exercises private-project archive, read-only, restore, and permanent
deletion rules. It also confirms that the public sandbox is protected. Run it after PostgreSQL
is ready with `npm run test:integration`.

Package-level unit tests remain next to their owning package.
