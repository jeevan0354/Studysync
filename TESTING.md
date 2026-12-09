# Verification results

Executed with Node 22.16.0:

- `npm test` equivalent (`node --test backend/test/*.test.cjs`): 8/8 passed. Covers pure section and conversation membership checks, including denial of unrelated admins for DMs, and basic attachment signature validation.
- All backend JS and setup script files passed `node --check`.
- All six frontend JS/JSX files parsed without syntax diagnostics using TypeScript's parser.
- Both package manifests' direct dependency declarations match their lockfile root entries.
- `node scripts/setup.cjs` created a random 96-character hexadecimal JWT secret; a second run left the existing file unchanged. The generated `.env` was removed before packaging.
- Frontend `npm ci --offline` failed with ENOTCACHED for xmlhttprequest-ssl. Backend `npm ci --offline --ignore-scripts` failed with ENOTCACHED for xtend. MongoDB executable is unavailable in the test environment. Therefore no complete dependency installation, production build, live browser/database/API/socket test, or actual cloud deployment was verified.

Unit tests do not prove complete API authorization or end-to-end functionality. Run `npm run setup`, `npm test`, `npm run build` and the manual tests described in README before deployment. Use a fresh database; the seed must not target production. Check unauthorized downloads and role access using separate browser accounts, upload valid and oversized files, reconnect after disconnecting, and restart the backend to verify persistence. Test on the final HTTPS deployment as well.

## Follow-up verification

- Rechecked npm registry access: DNS resolution failed. Local MongoDB executable is still absent.
- Added `scripts/runtime-test.cjs` and root `test:e2e` / `test:browser` scripts for isolated real API, MongoDB, Socket.IO, attachment and browser smoke tests. The script passed syntax checking; its actual runtime execution is blocked by missing dependencies and MongoDB.
- Added conversation-scoped presence endpoint, normal-disconnect last-seen persistence, real read-status updates and visible-tab read marking. Backend and frontend parsing passed; these changes still require the runtime tests. No delivery acknowledgement is implemented.
- Re-ran the existing eight pure policy tests: 8 passed. They do not test the new presence routes or live integration.
- No live cloud deployment or visual comparison has been verified. Hosting and Atlas access are still required.

### Roster and deduplication update

- 13 Node unit tests pass (including five new import/chat tests using a mock user store).
- Chromium isolated parser checks pass for a deflated XLSX fixture with shared and inline strings, and quoted CSV names.
- Frontend JSX/JS parse checks and backend syntax checks pass.
- Added E2E scenarios for admin roster authorization, duplicate import, initial password change, section membership and repeat message send. These require a live MongoDB server and installed dependencies and were not executed here.
- The actual existing database was not accessed or modified. Old duplicates with separate database identities need review before deletion.
