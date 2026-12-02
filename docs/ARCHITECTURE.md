# Aristotle House Platform - Architecture

Version 1.0 - 2 December 2026. Covers Phase 1 in detail and leaves room for Phases 2 and 3.

## 1. Stack

| Concern | Choice | Why |
|---|---|---|
| App framework | Next.js 15 (App Router), TypeScript, React Server Components and server actions | One codebase for the internal workspace, client portal and supplier portal. Every read and write runs on the server, so permissions are enforced where the data lives. |
| Database | PostgreSQL 16 (Neon via the Vercel Marketplace in production, local Postgres in development) | Relational data with real foreign keys, `NUMERIC` money columns, transactions and unique constraints for idempotency. |
| ORM and migrations | Drizzle ORM and drizzle-kit, SQL migrations committed in `drizzle/` | Typed queries with migrations you can read. |
| Money | `NUMERIC(16,2)` in the database, `decimal.js` in code, never JavaScript floats | See section 7. |
| Auth | Email and password with bcrypt hashes, database-backed sessions in an httpOnly cookie | Clients and suppliers join by invitation link. SSO can be added later without changing the permission layer. |
| Files | Storage driver: local private folder in development, Vercel Blob private store in production | Files are never linked directly. Every download goes through `/api/files/[id]`, which checks the same permissions as the record the file belongs to. |
| PDF | Headless Chromium printing the same proposal snapshot as the web proposal (`google-chrome` locally, `@sparticuz/chromium` on Vercel) | One source of content and pricing for the web proposal and the PDF, with CSS page breaks. |
| Brand | CSS tokens, fonts and marks loaded from organisation settings | The final identity can be changed without code. |
| Hosting | Vercel, with Postgres and Blob attached to the project | Matches the decision made on 2 December 2026. |

## 2. Navigation

### Internal workspace (`/app`)
| Item | Contents | Phase |
|---|---|---|
| Home | My Work: my tasks, approvals waiting on me, deadlines, my opportunities' next actions | 1 |
| Pipeline | Opportunities in Kanban and list views, enquiry capture, go/no-go, stalled flags, weighted pipeline | 1 |
| Accounts | Companies, parent companies, brands, billing entities, contacts, activity history, CSV import and export, duplicate review | 1 |
| Projects | Project list and portfolio; inside a project: Overview, Tasks (list and board), Milestones and events, Creative review, Calendar, Budget | 1 (Gantt and dependencies in 2) |
| Calendar | Company, project and My calendar. Month, week, day and agenda views with filters | 1 |
| Suppliers | Directory, invitations, onboarding review, rates, status | 1 (RFQs and POs in 2) |
| Library | Proposal templates, project templates, budget templates and rate cards | 1 |
| Finance | Pipeline value, quoted vs baseline margin per job, approvals queue | 1 basic, 2 full |
| Settings | Organisation, brand, currencies, tax, approval thresholds, document numbering, users and roles, audit log | 1 |

### Client portal (`/client`)
Proposals shared with me, option selection, revision request, approval of a specific version, brief submission, and Creative review: designs, videos and PDFs with pinned and timestamped comments, approve or request changes per version. Milestones, invoices and status reports arrive in Phase 2.

### Supplier portal (`/supplier`)
Onboarding wizard, company profile, contacts, categories, coverage, capabilities, rates, insurance and licences with expiry dates. RFQs, POs and invoices arrive in Phase 2.

## 3. Roles and permissions

Internal users have one primary role. External users (client contacts, supplier users, crew) are scoped to records through explicit grants. All checks run in `src/lib/permissions.ts` and are called from every server action, route handler, search, export and file download.

Legend: **F** full, **E** edit, **V** view, **O** own records or records they are assigned to, **A** approve, **-** none.

| Capability | Leadership (admin) | Sales | Account manager | Creative | Producer | Procurement | Finance | Client contact | Supplier user |
|---|---|---|---|---|---|---|---|---|---|
| Accounts and contacts | F | E | E | V | V | V | V | - | - |
| Opportunities and pipeline | F | E | E | V | V | - | V | - | - |
| Briefs | F | E | E | E | E | V | V | Submit own | - |
| Costing (internal costs, markup, margin) | F, A | V | E | - | E | E | V, A | - | - |
| Low-margin or discount approvals | A | - | - | - | - | - | A | - | - |
| Proposal studio (draft) | F | E | E | E | E | - | V | - | - |
| Issue proposal to client | F | E | E | - | E | - | - | - | - |
| View issued proposal (client-safe) | F | V | V | V | V | - | V | Granted only | - |
| Approve proposal version | - | - | - | - | - | - | - | Named approver only | - |
| Convert to project | F | - | E | - | E | - | - | - | - |
| Projects, tasks, milestones | F | V | E | O | E | O | V | Published items (2) | Shared items (2) |
| Project budget and margin | F | - | V | - | E | V | F | - | - |
| Supplier directory | F | V | V | V | V | F | V | - | Own record only |
| Supplier sensitive records (licences, insurance, bank details) | F | - | - | - | V | F | F | - | Own record only |
| Supplier invitations and approval | F | - | - | - | E | F | - | - | - |
| Creative review (upload, share, resolve) | F | - | E | E | E | - | - | Comment and decide on shared versions of their projects | - |
| Calendar | Company | Company | Company | Company | Company | Company | Company | Shared items | Shared items |
| Library and templates | F | V | E | E | E | V | V | - | - |
| Settings, users, audit log | F | - | - | - | - | - | V (audit) | - | - |
| CSV export | F | Accounts, pipeline | Accounts, pipeline | - | Projects | Suppliers | All finance | - | - |

Rules that sit on top of the matrix:
- Internal costs, supplier quotes, rates, markup, margin and internal notes are stripped from every client-facing page, PDF and API response by building client output from a separate `ClientProposalSnapshot` type that has no cost fields at all.
- A supplier user can only load the supplier record linked to their account. Other suppliers' records return 404, not 403, so their existence is not revealed.
- A client contact can only open a proposal version if a `proposal_recipients` row exists for that contact and version. Direct links, file links and PDF links all run through that check.

## 4. Core data model (Phase 1)

```
organisations (settings JSON: currency, tax, thresholds, numbering, brand)
users (role, kind: internal|client|supplier) - sessions - invitations
accounts (kind: prospect|client|agency, parent_account_id) - brands - billing_entities
contacts (account_id, user_id nullable for portal access, is_decision_maker, is_procurement)
activities (polymorphic notes, calls, emails, meetings against account/opportunity/project)
pipeline_stages (configurable, probability default, is_won, is_lost)
opportunities (account, brand, owner, stage, source, value, probability, close date,
               pitch deadline, event date, next action + due, go/no-go, win/loss reason,
               stalled_after_days)
briefs (1 per opportunity, structured fields, submitted_by)
creative_concepts (opportunity, title, summary)
files (owner_type, owner_id, storage key, visibility: internal|client|supplier)
suppliers (status: invited|pending|approved|suspended, categories, coverage, capabilities)
supplier_users - supplier_rates (unit, rate, currency, valid_to) - supplier_documents (expiry)
rate_cards - rate_card_items (internal labour and standard rates)
budget_templates - budget_template_lines
estimates (opportunity, status, currency, tax rate, version counter)
estimate_options (estimate, name, sort, is_recommended)
estimate_lines (option, category, description, supplier_id, rate source, unit, qty, days,
                unit_cost, overtime, markup_pct, is_pass_through, is_taxable, is_fee)
estimate_changes (who, when, field, old, new) - approval_requests (margin/discount)
proposal_templates (layout tokens, default sections)
proposals (opportunity, estimate, template, status, current_version)
proposal_sections (draft content: layout, heading, body, images, sort)
proposal_versions (immutable snapshot JSON, number, status: issued|superseded|approved|
                   revision_requested, pricing_display, issued_by, issued_at)
proposal_recipients (version, contact, can_approve)
proposal_approvals (version, option key, approver, timestamp, ip, user agent)
projects (account, opportunity, source proposal_version UNIQUE, owner, phase, dates)
project_events (venue, city, start, end, timezone, is_date_locked)
project_members - workstreams - milestones (date, is_fixed) - tasks (milestone offset,
               assignee, status, priority, due, start, estimate hours)
project_budget_lines (baseline copied from approved option, cost/sell)
creative_assets (project, kind: design|video|document, status) - creative_versions (file, note, shared_at,
               status) - creative_comments (x/y pin %, video time, internal flag, resolved) - creative_decisions
project_templates - template_milestones - template_tasks (offset_days from milestone)
venues - calendar_items (holds and bookings; tasks and milestones feed the calendar directly)
audit_log (actor, action, entity, before/after JSON, at)
idempotency_keys (key, scope, result) and unique business keys
```

Campaigns and events: a project is the campaign. It holds scope, budget and the client relationship. Each `project_event` is one show day, venue or city. Tasks, milestones and (in Phase 2) bookings and costs can be attached to an event, so a five-city tour has one budget and five schedules.

## 5. Key decisions that affect the architecture

1. **Issued proposals are immutable snapshots.** Issuing writes the full client-safe content and calculated pricing into `proposal_versions.snapshot`. The web proposal and the PDF both render that snapshot, so they can never disagree, and later edits to the costing cannot change what the client approved.
2. **Approval is tied to a version and an option.** Approving version 3 option B is a row with those keys. Commercial approval and contract execution are separate events (contract arrives in Phase 2).
3. **Conversion is idempotent twice over.** `projects.source_proposal_version_id` is UNIQUE, and the action runs in a transaction that returns the existing project if one exists. Double clicks and retries can't create a second project.
4. **Confirmed event dates are locked.** `project_events.is_date_locked` and `milestones.is_fixed` stop template application and rescheduling from moving them. Only admins and producers can unlock, and the change is audited.
5. **Templates schedule relative to anchors.** A template task says "21 days before load-in". Applying a template resolves anchors against the project's milestones, shows a preview, and only then writes tasks.
6. **Calendar is a view, not a copy.** Company, project and My calendar read from tasks, milestones, project events, opportunity pitch deadlines and calendar items (holds). Opening an item edits the source record. Google and Outlook sync (Phase 3) will be one-way out first, with our database as the source of truth.
7. **Fonts.** Zalando Sans Expanded (headlines and logo) is served from the app. The toolkit names Aktiv Grotesk for text, which is a commercial font; the app uses Inter (the type spec in the deck) until a web licence for Aktiv Grotesk is bought. Swapping is one setting.

8. **Creative review lives on the project.** A client sees an asset only if they are a named contact on its project, and only versions the team has shared. Comments store pin position as a percentage of the frame and, for video, the timestamp, so they survive any screen size. Internal notes never leave the server for client users.
9. **Large uploads.** On Vercel, function requests are capped at 4.5 MB, so creative files upload directly from the browser to the private Blob store with a short-lived token; locally they post with the form.

## 6. Build sequence

1. Foundation: schema, migrations, auth, permissions, audit log, brand tokens, app shell.
2. CRM and pipeline, enquiry capture and briefs.
3. Supplier invitations, onboarding and directory.
4. Costing workspace on supplier and internal rates.
5. Proposal studio, issue, web proposal, PDF.
6. Client portal and approvals.
7. Project conversion, templates, tasks, My Work, calendars, budget view.
8. Seed data and acceptance checks.
9. Deploy and document.

## 7. Money and rounding rules

- All amounts are stored as `NUMERIC(16,2)` with their currency. Rates and quantities are `NUMERIC(16,4)`.
- Calculations use `decimal.js` with 20 significant digits. No floating point anywhere on a money path.
- Line cost = unit cost x quantity x days (+ overtime). Rounded half-up to 2 decimals **per line**.
- Line sell = line cost x (1 + markup %). Rounded half-up to 2 decimals per line. Pass-through lines carry 0% markup by default. Agency fee lines are sell-only (cost 0).
- Subtotals are the sum of rounded lines. Discounts apply to the sell subtotal. Contingency is a percentage of cost, added to both cost and sell (billed at cost, so it protects the budget without adding margin).
- Tax is calculated once on the taxable sell subtotal and rounded half-up to 2 decimals. UAE VAT 5% is the default rule, configurable per organisation.
- Gross profit = sell excluding tax - cost. Markup % = GP / cost. Margin % = GP / sell. Example: cost AED 100,000, sell AED 125,000 ex tax gives GP AED 25,000, markup 25%, margin 20%.
- Pass-through costs count in revenue and cost, so they dilute margin. The reports show margin both including and excluding pass-through so leadership can see agency margin on fees and creative alone.

## 8. Assumptions for routine choices

- One organisation, AED operating currency, 5% VAT, Asia/Dubai time zone, all configurable in Settings.
- Low-margin threshold 20% gross margin and discount threshold 10%; below or above these, issuing a proposal needs Leadership or Finance approval.
- Email sending is not connected in Phase 1. Invitations and notifications produce copyable links and appear in the in-app notifications list.
- Document numbering: `AH-P-0001` for proposals, `AH-J-0001` for projects.
