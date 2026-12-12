# n8n-nodes-tracepass

n8n community node for TracePass — automate EU Digital Product Passport
workflows (products, passports, EPCIS supply-chain events, DPP scope checks) over the TracePass
v1 REST API.

## Publishing — via GitHub tag push, NOT `npm publish`

**Do not run `npm publish` from a laptop.** This package is published to npm
**only** by the `Publish` GitHub Actions workflow (`.github/workflows/publish.yml`),
which triggers on a **`v*.*.*` git tag push** and authenticates via **OIDC
trusted publishing** (no `NPM_TOKEN` secret; npm provenance is signed by GitHub's
OIDC infrastructure). As of May 1 2026, n8n *requires* community nodes to be
published this way (provenance attestation), so local `npm publish` is both
unauthenticated here (`npm whoami` → `ENEEDAUTH` by design) and non-compliant.

### Release steps

The canonical path is the interactive `npm run release` (lints, builds, prompts
for a version bump, updates changelog, commits, tags, pushes — the tag push then
triggers CI). When the version bump has **already** been made by hand in
`package.json` (e.g. an agent edited it as part of a feature), don't re-bump —
just tag the release commit and push the tag:

```bash
# package.json version is already at the target, e.g. 1.0.4
git push origin master                 # land the code + version bump first
git tag -a v1.0.4 -m "v1.0.4 — <what>"   # v-prefixed (workflow filter 'v*.*.*'); ANNOTATED — this
                                         # repo's git config refuses a lightweight tag ("no tag message?")
git push origin v1.0.4                 # this push triggers publish.yml → npm
```

Watch the run: `gh run watch` (or the Actions tab). The published version appears
at https://www.npmjs.com/package/n8n-nodes-tracepass within a minute or two of a
green run.

### Gotchas (learned the hard way — see publish.yml comments)

- **Tag prefix is `v`** (`v1.0.4`), matching the original `v1.0.0` tag and the
  workflow's `tags: ['v*.*.*']` filter. A bare `1.0.4` tag will NOT trigger it.
- **The v1.0.1 / v1.0.2 runs failed** because an empty `NODE_AUTH_TOKEN` (from a
  non-existent `NPM_TOKEN` secret) made npm send an unauthenticated request and
  bail before the OIDC code path. The fix is to leave `NODE_AUTH_TOKEN` unset
  entirely so npm falls through to OIDC. Don't add an empty token env back.
- **OIDC trusted publishing** must be configured once on npmjs.com (package
  settings → Trusted Publishers → GitHub Actions, workflow `publish.yml`).
- The version in `package.json` and `package-lock.json` must match before tagging
  — `npm install --package-lock-only` syncs the lockfile after a manual bump.
- **CI and publish must install with the same npm** (both run
  `npm install --global npm@latest` before `npm ci`). The current npm blocks install
  scripts not covered by `allowScripts`, so `isolated-vm`'s native build (a
  transitive dev dependency that lint, test and build never load) is skipped. The
  npm bundled with Node 26 LTS still runs it, finds no prebuild and fails compiling,
  so a workflow without the upgrade goes red while the other publishes fine.
- **`actions/setup-node` stays on v5**, not v7: v7 removes the dummy
  `NODE_AUTH_TOKEN` export, and the OIDC publish path's behaviour depends on how that
  token is set (see the v1.0.1/v1.0.2 note). Move to v7 only with a test release.

## Build, lint & test

**An OpenAI key is used only for local n8n AI-agent test workflows** (the platform itself
uses only Anthropic). It belongs to this workspace and never to another project. If it
is missing, say so and ask; don't hunt the machine for one.

```bash
npm run build      # n8n-node build — compiles TS to dist/, copies icons
npm run check      # everything below, in order; must pass before a merge or push to master
npm run lint       # n8n-node lint — n8n node-spec linter (naming, display rules)
npm run lint:standard  # the shared @tracepass/code-standard ESLint rules (nodes, credentials, tests)
npm run format:check   # Prettier with n8n's own settings (.prettierrc.js)
npm run typecheck  # tsc --noEmit
npm test           # vitest — routing + description integrity
npm run hooks:install  # once per clone: the pre-push hook that runs `check` on pushes to master
```

`eslint.config.mjs` must stay n8n's default (its lint fails in strict mode otherwise,
which n8n Cloud needs), so the shared standard runs as the separate `lint:standard`
pass with `eslint.standard.config.mjs`. `tsconfig.json` extends the standard's
TypeScript base. n8n's lint forbids lifecycle scripts such as `prepare` in a community
node, so the pre-push hook is installed by hand with `npm run hooks:install`, not on
`npm install` as in the other repos.

**`npm test` is the only thing that can catch a wrong URL.** The node is
declarative: the URLs are *data*, so a route renamed on the platform passes lint
and build and fails in a user's workflow after publish. `tests/routing.test.mjs`
compares every routing block's URL shape against the platform's real routes under
`tracepass-platform/src/app/api/v1`, and its method against the methods that route
exports. A coverage test reads the published OpenAPI spec (the marketing repo's
`public/openapi.json`, or `TRACEPASS_SITE_DIR/public/openapi.json`): every spec
operation has an n8n operation or an entry in `ABSENT_ON_PURPOSE` with the reason, and
an entry goes stale (and fails) once the node offers it or the spec drops it. A new v1
endpoint therefore fails here until someone decides. The test also catches a `{{…}}` URL missing its
leading `=` (the braces would ship literally), an operation option with no routing
block, and a lost credential auth-gate.

**Run it with `tracepass-platform` and `tracepass` checked out as siblings.** Each
cross-repo comparison self-skips when its repo isn't there — that keeps CI green (it clones this
repo alone), but it also means a solo run silently checks less. Before cutting a
release, run it where the platform is present.

**The test is `.mjs`, not `.ts`, and must stay that way.** The n8n linter enforces
the community-node "no dependencies" rule via
`@n8n/community-nodes/no-restricted-imports`, scoped to **`**/*.ts`** — every
TypeScript file in the repo, not just `nodes/` and `credentials/`. A `.ts` test
importing `vitest` and `node:fs` fails CI with four errors and is reported as an
*n8n Cloud compatibility issue*, i.e. it threatens the verification badge. `.mjs`
sits outside that glob; vitest still resolves the node's `.ts` source from it.

Two dead ends, so nobody re-walks them: **`npx n8n-node cloud-support disable`**
(the CLI's own suggestion on failure) switches the package to
`configWithoutCloudSupport` and drops strict mode for the node source too —
trading verification for a test-file lint error. And **editing
`eslint.config.mjs`** to ignore `tests/` is rejected outright: strict mode
requires that file be byte-identical to the default re-export
(`Strict mode violation: eslint.config.mjs has been modified`). `npm run build` regenerates
`dist/`; the published package serves from `dist/` (see `files` in package.json).

**The n8n linter is the authority on operation `name`/`action`/description wording
— it overrides style intuition.** Two rules it enforces that bite when adding an
operation: (1) `options` must be **alphabetised by `name`** (e.g. a new "Compliance"
op sorts between "Archive" and "Create" — the linter's autofix message tells you the
exact order); (2) `action` must be **sentence-case** — it rejected a possessive
`"Check a passport's compliance"` but accepted `"Check passport compliance"`. Don't
fight it for prettier text; ship what `npm run lint` accepts. The lint pass also
covers most verified-node guideline checks (declarative, no runtime deps, naming) —
a new *action* on an existing resource doesn't risk the verified badge.

**Dependabot alerts here are lockfile-only, and `overrides` is refused.** The package
declares no dependencies, so nothing in an alert ships to users. GitHub still labels
the `n8n-workflow` peer's tree "runtime". The fix that works is updating the n8n tooling
(`@n8n/node-cli`, `n8n-workflow`; both `"*"`) with `npm update`. What is pinned inside
n8n's own packages (zod 3 in `n8n-workflow`, the AI SDK's `qs`/`stream-json`/`uuid`) stays
until n8n moves. Two dead ends: an `overrides` field fails `npm run lint`
(`@n8n/community-nodes/no-overrides-field`), and forcing zod 4 breaks `n8n-workflow`
(`z.string().ip is not a function`).

## Node structure (declarative — no hand-written `execute()`)

- `nodes/TracePass/TracePass.node.ts` — node definition. `requestDefaults.baseURL`
  comes from the credential; every operation declares its HTTP `method` + `url`
  via declarative `routing`, so there's no imperative request code.
- `nodes/TracePass/{Passport,Product,Epcis,Template,Scope}Description.ts` — per-resource
  operations + fields. Each operation's `routing.request` maps to one v1 endpoint;
  each field's `routing.send` maps to a body/query property.
- **A `json` parameter reaches routing as the text the user typed, and a `send`
  without `property` sends nothing** (n8n-core's `routing-node.js`). So a JSON field
  sent under a key needs `value: PARSED_JSON`, and one that IS the body needs
  `preSend: [jsonParameterAsBody('<name>')]` (both in `JsonInput.ts`). Without them
  the API got strings (400) or an empty body, and seven operations never worked from
  n8n. `tests/json-parameters.test.mjs` fails a `json` parameter sent any other way.
  A routing test only checks the config; to see the bytes n8n really sends, run the
  node in the `n8nio/n8n` image (`N8N_CUSTOM_EXTENSIONS` pointing at `package.json` +
  `dist/`, node type `CUSTOM.tracePass`) against an echo server.
- `credentials/TracePassApi.credentials.ts` — API key (`tp_…`) + base URL.
  Sent as `Authorization: Bearer {{apiKey}}`. Shown when the node's
  **Authentication** selector is **Access Token** (the default).
- `credentials/TracePassOAuth2Api.credentials.ts` — OAuth 2.0 authorization-code
  **+ PKCE** (`extends: ['oAuth2Api']`) against the platform's authorization
  server (`/api/oauth/{authorize,token}`); n8n stores + auto-refreshes the
  tokens. Shown when **Authentication** is **OAuth2**. The two credentials are
  mutually exclusive (`displayOptions` on `authentication`) — API key for simple
  server-to-server, OAuth2 for user-delegated least-privilege/revocable access.

### Operation labels stay literal (and English)

Operation `name`/`value` strings (e.g. `Create`, `Create Batch`, `Get by Serial`)
are literal node-UI identifiers. They are NOT localised and must match what the
marketing site's API docs list verbatim — `PASSPORT_OPS` in the marketing repo's
`src/data/api-docs/prose/n8n.tsx` mirrors this list. When you add/rename an
operation here, update that constant in the marketing repo in lockstep. The routing
test compares every resource's list there (`PRODUCT_OPS`, `PASSPORT_OPS`, …) with the
node's option names, so the marketing change goes out first; point `TRACEPASS_SITE_DIR`
at the marketing branch to test before it lands.

### Endpoint truth source

Body shapes, response shapes, and limits must match the platform's v1 routes
(`tracepass-platform/src/app/api/v1/`) and the OpenAPI spec
(`tracepass/public/openapi.yaml`). Notably: `POST /api/v1/passports/batch` creates
draft passports seeded like a single create (every template key, product and
template defaults) — field values are NOT accepted in the batch body; they're set
afterwards via Update Field or AI extraction. The `Create Batch`
operation's description says so, on purpose.

---
*The v1 API contract is owned by the TracePass platform; release procedures and cross-repo conventions live in the private workspace tooling, not in this public repo.*
