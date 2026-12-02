# Aristotle House platform

One operating system for Aristotle House: sales pipeline, briefs, costing, premium proposals, client approvals, suppliers, projects, calendars and creative review. Internal team, clients and suppliers all use the same application and database, each seeing only what they're allowed to.

Built in the Route 02 "Heatmap" identity: Ink, Bone, Lyceum violet and Signal pink, Zalando Sans Expanded headlines.

- Architecture, role matrix and data model: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- Acceptance results (75 of 75 passing): [docs/ACCEPTANCE.md](docs/ACCEPTANCE.md)
- Backlog and integrations: [docs/BACKLOG.md](docs/BACKLOG.md)

## What's in this release

| Area | What works |
|---|---|
| CRM | Accounts with parent companies, brands, billing entities, contacts, decision-maker and procurement flags, communication history, CSV import and export, duplicate review and merge |
| Pipeline | Kanban and list, enquiry capture (inbound, referral, tender, RFP), owner, value, probability, pitch and event dates, next action, go/no-go, stalled flags, win and loss reasons, weighted pipeline, forecast GP, conversion rate |
| Briefs | Structured 11-field brief, creative routes, files and moodboards, client brief submission from the portal |
| Suppliers | Invite-only onboarding, supplier portal (profile, categories, coverage, licence and insurance with expiry, rates, documents), approval and suspension, searchable directory, restricted compliance data |
| Costing | Options A/B/C side by side, internal rate card, supplier rates, budget templates, quantities, days, overtime, markup, pass-through, fees, discount, contingency, VAT, decimal money, live totals, change history, low-margin and discount approvals tied to the exact numbers |
| Proposals | Studio with 16 page layouts and three templates, reorder, hide, images (brand library or uploads), single, grouped or itemised pricing, private web proposal, PDF from the same frozen snapshot, versions, recipients and approvers, revision requests |
| Client portal | Proposals, option choice and approval on a specific version, revision requests, comments, brief submission, **creative review** |
| Creative review | Designs, videos and PDFs per project with versions. Clients pin comments on designs, comment on videos at a timestamp, request changes or approve a specific version. Team resolves comments, uploads the next version, shares again. Internal notes stay internal |
| Projects | One-click, retry-safe conversion from an approved version, budget baseline, team, client contacts, event days (multi-city), milestones with locked confirmed dates, production templates scheduled back from doors open, tasks with list and board views, checklists, comments, bulk assign and reschedule, budget with committed, actual and forecast |
| Calendar | Company, project and My calendar from one model: tasks, milestones, events, venue holds, crew bookings, pitch deadlines. Day, week, month, agenda, filters, expired holds |
| Platform | Server-side permissions on every page, action, export and file, private files with permission-checked downloads (video range requests included), audit log, idempotent issuing and conversion, configurable currency, tax, thresholds, numbering and brand |

## Going live

1. In Vercel, add `RESEND_API_KEY` (or `POSTMARK_SERVER_TOKEN`) and `EMAIL_FROM`, e.g. `Aristotle House <studio@yourdomain.com>`.
2. Clear the demo and create your Leadership login: `npm run go-live -- --confirm --name "Your Name" --email you@yourdomain.com` (run with the production `DATABASE_URL`), then remove `SEED_DEMO` in Vercel.
3. Invite the team from Settings. Settings shows a go-live checklist.

## Run it locally

Requirements: Node 20 or 22, PostgreSQL 14+, Google Chrome (for PDF export).

```bash
npm install
cp .env.example .env.local          # then edit DATABASE_URL if needed
createdb aristotle                  # or use any empty Postgres database
npm run db:migrate
npm run db:seed
npm run build && npm start          # http://localhost:3000
```

`npm run db:reset` wipes and reseeds a local database (it refuses to touch a remote one).

Tests:

```bash
npm run test:unit                   # money maths and rounding
npm run test:acceptance             # 75 end-to-end checks in headless Chrome (needs a fresh seed and the app running)
```

## Demo accounts

All passwords: `Aristotle2027!` (fictional people and companies).

| Who | Email | Sees |
|---|---|---|
| Nadia Karam, Leadership | nadia@aristotlehouse.demo | Everything, settings, approvals |
| Omar Saleh, Sales | omar@aristotlehouse.demo | Accounts, pipeline, proposals |
| Leila Haddad, Account manager | leila@aristotlehouse.demo | CRM, costing, proposals, projects |
| Sami Aziz, Creative | sami@aristotlehouse.demo | Briefs, proposals, creative review |
| Rania Fares, Producer | rania@aristotlehouse.demo | Costing, projects, suppliers |
| Karim Nasser, Producer | karim@aristotlehouse.demo | As above |
| Hana Yousef, Procurement | hana@aristotlehouse.demo | Suppliers, costing |
| Daniel Mendes, Finance | daniel@aristotlehouse.demo | Finance, approvals, budgets |
| Maya Rahman, client (Solea) | maya@solea.demo | Solea proposals and creative only |
| James Cole, client (Orbit) | james@orbit.demo | Nothing of Solea's |
| Rashid Khan, supplier (Kinetic) | ops@kinetic.demo | Kinetic's own record only |
| Elena Petrova, supplier (Lumen) | bookings@lumen.demo | Lumen's own record only |

## Sample job walkthrough

The seed includes a finished example, **Solea Summer Sound pop-up** (three nights at D3, AED 727,578 ex VAT).

1. **Pipeline** → open *Solea Summer Sound pop-up*. Overview shows the deal, go/no-go and activity; *Brief and creative* has the structured brief and two creative routes.
2. **Costing** shows Option A (Signature pavilion) and B (Compact pop-up) built from Kinetic, Lumen, Crew & Co and Mirage rates, with margins around 29%, the side-by-side comparison and change history.
3. **Proposal** → *Web proposal* opens the 13-page Heatmap pitch exactly as the client sees it; *PDF* downloads the A4 landscape version. Version 1 was approved by Maya, option A.
4. **Open project AH-J-0001**: 24 tasks scheduled back from 18 February, locked event date, budget baseline from option A, team and client contacts.
5. **Creative review** tab: a backdrop on version 2 after Maya's pinned comments on v1, a teaser video with a comment at 0:04, and an approved pavilion design.
6. **Calendar**: February 2027 shows the build, event, milestones and tasks; the provisional Dune hold shows as expired.
7. Sign in as **maya@solea.demo** to see the client side: proposals, the approved option, and the creative waiting for review. Sign in as **james@orbit.demo** to confirm none of it is visible.

To run a fresh job end to end, follow the acceptance flow in [docs/ACCEPTANCE.md](docs/ACCEPTANCE.md): log an enquiry, invite a supplier, cost two options, issue, approve as the client, convert, apply a template.

## Deploying to Vercel

1. Push this repository to GitHub and import it in Vercel (framework: Next.js).
2. Add **Neon Postgres** from the Vercel Marketplace to the project. It sets `DATABASE_URL`.
3. Add a **private** Vercel Blob store to the project. It sets `BLOB_READ_WRITE_TOKEN`.
4. Set environment variables: `STORAGE_DRIVER=blob`, `RENDER_SECRET` (a long random string), `APP_URL` (the production URL), `NEXT_PUBLIC_DIRECT_UPLOAD=1` (so large videos upload straight to Blob, past the 4.5 MB function limit).
5. Run migrations and the seed once against the production database from a machine with the env vars: `npm run db:migrate && npm run db:seed`. Skip the seed when going live with real data and create the first Leadership user instead (see `scripts/seed.ts` for the shape).
6. If Deployment Protection is on for production, set `VERCEL_AUTOMATION_BYPASS_SECRET` so PDF rendering can reach its own print page.

Use a Pro plan: Hobby is limited to non-commercial use and its function limits are tight for PDF rendering.

## Project layout

```
src/app/app/*          internal workspace
src/app/client/*       client portal
src/app/supplier/*     supplier portal
src/app/p, /print      web proposal and the PDF print route
src/app/api/*          files, PDF export, CSV export, direct uploads
src/app/actions/*      server actions (all permission-checked)
src/lib/*              money, permissions, auth, storage, scheduling, snapshots, calendar
src/db/schema.ts       data model; migrations in drizzle/
scripts/               migrate, seed, reset, acceptance
```
