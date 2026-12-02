# Backlog

## Done since Phase 1
- Supplier quote requests: send from costing to several suppliers, suppliers price it in their portal, replies compare side by side and drop into costing
- Supplier prices in SAR or USD converted at the Settings rate; expired prices hidden from quoting and flagged to the supplier
- Deal page with stage track, won and lost with reasons, follow-ups with reminders, timeline, quick updates
- Contacts directory and contact pages; follow-ups on deals, accounts and contacts; My Work follow-up list
- Leadership dashboard with animated charts; sales reports by owner, source, loss reason, month and client
- Email sending through Resend or Postmark once a key is added; go-live script and checklist

## Phase 2: run production and close the job
- Supplier RFQs from the directory: brief per supplier, availability, options, quote revisions and expiry, provisional holds, side-by-side quote comparison feeding costing
- Purchase orders, supplier deposits, delivery tracking, supplier invoices matched to POs and approved changes
- Contracts and scope of work with signature status, client POs, deposit and payment schedules; contract execution recorded separately from commercial approval
- Change orders after sign-off: added and removed scope, price, cost, margin, schedule impact, client approval, applied to the current budget with the original baseline kept
- Gantt view, task dependencies, slip impact preview before applying (confirmed dates already stay fixed)
- Crew and freelancer profiles, skills, rates, shift bookings, call times, timesheets, double-booking detection across jobs
- Venue profiles in depth, permits, risk assessments, access passes, deliveries, load-in schedules
- Mobile event-day workspace: run of show, cue and call sheets, venue maps, emergency contacts, incident log, offline event pack
- Client status reports and published milestones in the portal
- Client invoices, payment milestones, outstanding balances, pre-event cash requirement
- Reconciliation and final margin with drill-down to source records
- Creative review extras: side-by-side version compare, approvals linked to milestones (artwork to print), out-of-scope comments flagged into a change order, review on pitch-stage creative before a project exists

## Phase 3: scale
- Email (invitations, notifications, proposal and creative review alerts), Google Calendar and Outlook sync, accounting, e-signature
- Inventory, branded assets and rentals with availability and damage tracking
- Guest registration, RSVPs, accreditation, check-in, attendee data retention
- Deeper resource forecasting, branded post-event reports with KPI sources, workflow automations
- Searchable asset library with usage rights

## Integrations that need credentials or a business decision
| Integration | What's needed |
|---|---|
| Email sending | Built in. Add RESEND_API_KEY (or POSTMARK_SERVER_TOKEN) and EMAIL_FROM in Vercel, and verify the sending domain (SPF, DKIM) with the provider |
| Google Calendar / Outlook | OAuth app registration and a decision that this platform is the source of truth (one-way out first) |
| Accounting | Which system (Xero, QuickBooks, Zoho Books, NetSuite) and which side owns invoices and payments once connected |
| E-signature | DocuSign is already connected to Claude; needs an account, templates and a decision on who signs for Aristotle House |
| File storage | Vercel Blob (private) is wired. SharePoint or Google Drive sync would need a decision on the master copy |
| Fonts | Aktiv Grotesk web licence if you want it instead of Inter for body text |
| Hosting | Vercel Pro (commercial use), Neon Postgres plan with point-in-time restore, backup and restore drill before live jobs |
