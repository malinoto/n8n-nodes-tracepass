# n8n-nodes-tracepass

This is an n8n community node. It lets you automate
**[TracePass](https://www.tracepass.eu)** — the EU Digital Product
Passport platform — in your n8n workflows.

TracePass generates compliant Digital Product Passports (DPPs) for EU
regulations (ESPR, the Battery Regulation, and more). This node lets
you create and manage products, passports, and GS1 EPCIS 2.0
supply-chain events directly from n8n — no code.

[n8n](https://n8n.io) is a fair-code licensed workflow automation
platform.

[Installation](#installation) ·
[Operations](#operations) ·
[Credentials](#credentials) ·
[Example workflows](#example-workflows) ·
[Resources](#resources)

## Installation

Follow the
[community nodes installation guide](https://docs.n8n.io/integrations/community-nodes/installation/)
in the n8n documentation.

In n8n: **Settings → Community Nodes → Install**, then enter
`n8n-nodes-tracepass`.

## Operations

The operations below mirror the node's `nodes/TracePass/*Description.ts`
files; if they ever disagree, the code is right.

### Access Grant
Share restricted passport data with a partner (repairer, recycler, purchaser, …)
through a secret `pa_` token, and manage the grants issued.
- **Create** — a grant with a role, a label, a scope (whole company, chosen
  products or chosen passports), and optionally a purpose, evidence and an
  expiry (default 12 months). The secret token comes back **once**, in the
  `token` field of the response: hand it to the recipient, do not log or store
  it. It cannot be shown again; if lost, revoke the grant and create a new one.
  A repeated request with the same idempotency key returns the grant with
  `tokenDelivered: true` and no token
- **Get** / **Get Many** — read one grant or list them (filter by role, status,
  passport or product); never returns a token
- **Get Activity** — the access log of a grant
- **Update** — change a grant's label, purpose, evidence, expiry or scope; to
  change the scope set *Scope Kind*, plus *Scope IDs* for chosen products or
  passports. A grant without an expiry is set in the TracePass dashboard, the API
  or the MCP server
- **Revoke** — end a grant at once; safe to repeat

Needs an OAuth2 credential with the `access_grants:read` / `access_grants:write`
scopes (writing as an admin), or an API key whose owner switched on "May manage
access grants" for that key in the dashboard. Authority roles (market
surveillance, notified body, commission, customs) are dashboard-only end to end:
they cannot be created, changed or revoked through the API.

### Product

- **Create** — add a product to the catalogue
- **Create Batch** — create up to 100 products in one call, with partial
  success per item; the whole batch is counted against the daily write cap
  upfront (if it would exceed the cap, nothing is created — 429). Products
  are not billable on their own
- **Archive** — soft-archive a product (reversible, not deletion); blocked
  with 409 while any non-archived passport still references it
- **Get** — retrieve a product by ID
- **Get Many** — list products, with category / search filters
- **Get Links** — every published passport of a product with its serial,
  passport URL and status, plus the product's model page URL: the answer to a
  dealer or web shop asking for the links. **Format** JSON (paged with _Limit_
  and _Cursor_; also carries a QR API URL that needs your API credentials), CSV
  or ZIP (a passports file, a short message to forward and the model page QR;
  refused above 50,000 published passports). CSV and ZIP arrive as a binary file
- **Get Model QR** — the QR code of the product's public model page (SVG or
  PNG, as a binary file); set **GTIN** only when the product's published
  passports carry more than one. The model page is the GS1 address without a
  serial and shows only what is true of every unit
- **Update** — update a product's name, model, or description

### Passport

- **Create** — create a Digital Product Passport as a draft (a draft
  takes no plan DPP slot and is not billed; the slot, and any overage,
  is taken when it is published in the TracePass dashboard). For a repurposed, remanufactured or reused battery, add
  _Lineage (JSON)_ under _Additional Options_ to link the new passport
  to the original(s) (Battery Regulation Art. 77(7))
- **Create Batch** — create up to 100 passport _shells_ in one call (each
  item: a product ID plus a GS1 GTIN + serial or an EN 18219 identifier
  scheme; battery passports accept only GS1 or ISO 15459). Field values are
  not accepted here — set them afterwards with _Update Field_. Partial
  success per item; consumes one plan DPP slot per passport
- **Capture Measurements** / **Capture Measurements by Serial** — push
  over-life battery data from your own equipment (state of health, cycle
  counts and the other Battery Regulation Annex XIII point 4 values) into a
  published battery passport; metered against the plan's monthly measurement
  allowance, and paid plans keep counting past it at no charge
- **Get Measurements** / **Get Latest Measurements** (and their _by
  Serial_ forms) — read a battery passport's measurement history, or the
  newest value per field
- **Get** / **Get by Serial** — retrieve a passport by ID or by its
  serial number
- **Get Many** — list passports, with status / product filters
- **Get QR** / **Get QR by Serial** — render the passport QR code
  (SVG / PNG / JSON), optionally in the company brand colour or an
  explicit colour, by ID or by serial
- **Get Snapshots** — list a passport's immutability snapshots, newest
  first (one is written on publish and after every change to a non-draft
  passport), each with version, reason, actor, content hash and a
  re-verified `hashValid`, plus `hashMethod` (`jcs-sha256` for new snapshots,
  `sorted-json-sha256` for older ones), `previousHash` (hash chain) and
  `chainLink`, with a chain verdict over all snapshots on the list; set _As Of_ to get the version valid at a given
  moment instead
- **Get Snapshot** — the full archival record of one snapshot: the complete
  JSON-LD the passport asserted at that time, plus its content hash, hash
  method and previous hash (re-verified on read)
- **Compliance** — get a three-tier compliance verdict (compliant /
  compliant_with_warnings / incomplete) with regulation-cited findings —
  missing required fields/parties, format issues, and per-category
  conditional rules
- **Registry Readiness** — check whether a passport would pass the EU DPP
  Registry's formal submission gate (mandatory fields present, correct
  formatting, a resolvable public link). The registry's mechanical
  pre-submission check, not the substantive compliance verdict. Battery only
- **Get Registry Address** — prepare the address (UPI) to paste into the EU
  DPP Registry's online form for a published battery passport. The economic
  operator registers the passport itself on the Registry website under its
  own EU Login; TracePass prepares the address and records the preparation,
  and never submits. Returns `{ upi, preparedAt }`; refused with 409
  (`not_a_battery`, `not_published`, `registered_in_production`,
  `registry_not_ready` with `findingDetails`, `invalid_upi`). Battery only,
  paid plans
- **Create Registry Upload File** — build the EU DPP Registry upload file
  for 1–100 battery passports (_Passport IDs_, comma-separated), for the
  operator to upload on the Registry website. Only passports that would pass
  go in; the rest come back in `excluded` with a reason, because the Registry
  rejects the whole file over one bad entry. Returns
  `{ xml, filename, included, excluded }` — save `xml` under `filename`.
  Paid plans
- **Record Registry Result** — record what the operator reports after acting
  on the Registry website. _Production_: the passport is registered
  (optional _Date of Placing on the Market_ and _Registration ID_); the
  operator parties lock. _Acceptance_: a test result (_Passed_ / _Failed_,
  optional _Error Code_) with no legal effect. The operator's statement —
  TracePass does not verify it with the Registry. Paid plans
- **Undo Registry Result** — remove a mistakenly recorded production or
  acceptance result (TracePass's record only, never the Registry; a
  registration made through an EN 18222 registry API is not undone here).
  Paid plans
- **Prepare Registry Submissions** — take the next battery passports a person
  approved for registration in the TracePass dashboard, as ready-made EU DPP
  Registry requests. Your workflow sends each `registryRequest` unchanged under
  the operator's own Registry service account, with `idempotencyKey` as the
  `Idempotency-Key` header; TracePass never submits and never receives the key.
  Returns `{ submissions, leftOut, hasMore }`. _Environment_ is the test
  Registry by default; production answers 409 `registry_environment_not_open`
  until the Registry accepts it. One write per passport, paid plans
- **Report Registry Submission** — report what the Registry answered:
  _Submitted_ with the _Task ID_, then _Registered_ (the registration ID of
  every passport) or _Failed_ (the error codes). The operator's statement —
  TracePass does not verify it with the Registry. Paid plans
- **Get Registry Submissions** — the submissions with no result yet. Finish
  these first: the same request with the same key returns the original task,
  so nothing is registered twice. To run all of this without building a
  workflow, use the ready-made
  [registration tool](https://github.com/malinoto/tracepass-dpp-registry-tool)
- **Place on Market** — register a published battery passport through an
  EN 18222 registry API under your account's own registry access. The EU DPP
  Registry does not accept this path — for it, use _Get Registry Address_ or
  _Create Registry Upload File_, register on the Registry website, then
  _Record Registry Result_. Asynchronous: returns 202 (`placing`); read the passport to see
  `placed` (with `registrationId`) or `rejected` (with
  `registrationRejectionReason`), and run it again to retry a rejection.
  Refused with 409 and a code (`not_a_battery`, `not_published`,
  `already_placed`, `operator_id_missing`, `registry_not_configured`,
  `registry_not_ready` with `findings`). After placement the operator and
  facility identifiers are locked. Battery only
- **Get Condition Flags** / **Get Condition Flags by Serial** — read the
  condition-classification flags for a passport — approved yes/no facts
  (e.g. battery: `hasBMS`, `rechargeable`, `externalStorageOnly`,
  `isStationaryBess`) that gate conditional legal duties
- **Set Condition Flags** / **Set Condition Flags by Serial** — set or
  clear condition flags (flag → `true` / `false` / `null` to remove).
  **Warning:** approving a flag may make additional fields required — an
  empty required field will block publishing with a `conditional_missing`
  error
- **Set Party** — create or replace the economic operator for one role
  (manufacturer, importer, authorised representative, distributor,
  recycler, producer responsibility organisation): a legal name plus at
  least one identifier (GLN, legacy operator ID, or an EN 18219 operator
  identifier; an LEI is checked against the GLEIF register). After a
  battery passport is placed on the market, its operator and facility
  identifiers are locked (409 `operator_locked`)
- **Remove Party** — remove the party for one role; safe to repeat
- **Update Field** / **Update Field by Serial** — set the value of one
  passport field, by ID or by serial
- **Suspend** / **Suspend by Serial** — suspend a published passport
  (reversible), by ID or by serial
- **Archive** / **Archive by Serial** — archive a passport
  (**irreversible** — the public URL then shows an archive notice and machine
  formats answer 404; only an authority access grant still reads it), by ID or
  by serial.
  The optional **Reason** (Recycled, Never Placed, Duplicate or Error) is
  **required for battery passports**: a battery passport ends only when the
  battery has been recycled, was never placed on the market or put into
  service, or is a duplicate or erroneous record. A passport marked for
  deletion cannot be archived (409)
- **Mark for Deletion** / **Mark for Deletion by Serial** — the first of
  the two steps that delete a passport: the passport can no longer be
  edited, and a published one frees its plan slot. Takes the same
  **Reason**, required for battery passports. Refused (409) while a newer
  second-life passport names this one as its predecessor. Paid plans
- **Delete** — on a passport marked for deletion, the second step: a soft
  delete that erases nothing (the QR shows that the passport has ended).
  On a never-published draft or in-review passport, a permanent delete.
  Any other status answers 409. Paid plans

The **by-serial** operations address a passport by your own serial number.
A serial is unique only _within a GTIN_, so if the same serial exists under
two GTINs in your account a serial-only call returns **409** — set the
optional **GTIN (Disambiguator)** field to resolve the passport exactly.

### EPCIS Event

- **Export** / **Export by Serial** — export a passport's events as a
  GS1 EPCIS 2.0 document, by ID or by serial (the by-serial form takes
  the same optional GTIN disambiguator)
- **Capture** — submit EPCIS 2.0 events. **Error Behaviour** is sent as the
  `GS1-Capture-Error-Behaviour` header: **Rollback** (the default) stores
  none of the document's events when one is invalid, and the job is
  `failed`; **Proceed** stores the valid events and reports each invalid
  one in the job's errors. An event whose `eventID` is already stored is
  not stored again and is listed in `skippedDuplicates`. Event IDs
  TracePass issues are `urn:uuid:`. Captured events count against the
  plan's monthly event allowance.
- **Get Capture Job** — poll an async capture job
- **Query** — query the EPCIS event store with the standard EPCIS
  query filters, including Event ID (`EQ_eventID`)

### Scope

- **Check** — ask what EU law says for a product type matching the
  facts given: whether it needs a Digital Product Passport, from when,
  at which level, under which act and article, and the duties of each
  supply-chain role (manufacturer, importer, distributor). Not legal
  advice.
  Accepts an optional product category, role, act-namespaced facts
  (e.g. `battery.use`), placing date and precision, locale, and
  optional product ID / passport ID to pull in saved facts. Available
  on every plan, Free included. Counted against the scope-answer cap
  (≈100/day, 30/min burst), not the v1 daily read cap. 429
  `scope_answer_cap` with `Retry-After` past it.
- **Get Catalogue Report** — get the company-wide scope report: for
  every product and every distinct fact set among its passports,
  whether a passport is needed, from when, at which level and under
  which act. Filter by classification, category or _Changed Only_ to
  see only rows whose answer changed in the most recent run. Use
  `nextCursor` to page through the full report (up to 500 rows per
  page). Requires Growth plan or above (`scopeCatalogueEnabled`); 403
  `plan_upgrade_required` below that. Counts one v1 daily read per
  page.
- **Start Catalogue Run** — re-check every passport in the catalogue
  against the current scope rules. Returns 202 with a `runId`; 409 while a
  run is in progress, 429 `run_cooldown` when one finished too recently.
  Growth plan or above
- **Get Catalogue Run** — the status and counts of a run; once `status`
  is `done`, _Get Catalogue Report_ returns the fresh results

### Template

- **Get Many** — list the DPP category templates with their field
  count, required-field count, governing regulation and version
- **Get** — get the full regulatory field schema for one category
  (every field with its key, label, type, required flag, access
  level and governing regulation reference)

Templates are read-only reference data — use them to discover what a
compliant passport in a category requires _before_ creating products
and passports.

## Credentials

The node supports both of TracePass's auth methods. On the node, pick
one in the **Authentication** dropdown — n8n then shows the matching
credential type (you only fill in the one you chose):

| **Authentication** | Credential type      | Best for                                                           |
| ------------------ | -------------------- | ------------------------------------------------------------------ |
| **Access Token**   | TracePass API        | A key you own — single user, server-to-server automation           |
| **OAuth2**         | TracePass OAuth2 API | Acting on a specific user's behalf, with scoped + revocable access |

**Access Token (API key)** — the simplest. In the TracePass dashboard,
go to **Developer → API Keys**, create a key (it starts with `tp_`),
then create a **TracePass API** credential in n8n and paste it. Use
**Test** to verify the key before building a workflow. The whole
workspace is reachable (all-or-nothing).

**OAuth2** — for when the workflow should act as a particular user with
only the access they granted. Register an OAuth app in the TracePass
dashboard under **Developer → OAuth Apps** (a public/PKCE client works —
no secret needed), then create a **TracePass OAuth2 API** credential in
n8n and click **Connect**: you approve the requested scopes on a
TracePass consent screen, and n8n stores + auto-refreshes the tokens.
Request only the scopes the workflow needs (e.g.
`passports:read passports:write offline_access` — keep `offline_access`
so n8n can refresh). The user can revoke the connection any time under
**Developer → OAuth Apps → Connected Apps**.

For both, the _Base URL_ defaults to `https://app.tracepass.eu` —
change it only for a self-hosted or staging deployment.

## Example workflows

**Shopify → TracePass** — on a new Shopify order, create a passport
(product mapped by SKU, serial = order ID), then email the QR code
to the customer.

**Daily analytics digest** — a Schedule trigger lists yesterday's
passports and posts a summary to Slack.

**CSV → passports** — read a CSV of serial numbers and create a
passport per row.

## Compatibility

Requires n8n 1.x. Tested against the current n8n community-node API
(`n8nNodesApiVersion: 1`).

## Resources

- [TracePass API documentation](https://www.tracepass.eu/docs)
- [TracePass](https://www.tracepass.eu)
- [n8n community nodes documentation](https://docs.n8n.io/integrations/#community-nodes)

## License

[MIT](LICENSE.md)
