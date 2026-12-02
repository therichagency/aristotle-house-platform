# Phase 1 acceptance results

Run 2026-12-02T12:43:55.095Z against http://localhost:3000. **75 of 75 checks passed.**

Every check drives the real UI in headless Chrome as the named demo user, then verifies the database. Screenshots are in `docs/acceptance/`.

## 1. Create an enquiry, assign an owner, set the next action and add a structured brief

- ✅ Opportunity created in the Enquiry stage - AH-O-0006
- ✅ Owner assigned - leila@aristotlehouse.demo
- ✅ Next action and due date set - Qualify budget and dates with Aisha · 2026-12-04
- ✅ Structured brief saved with all 11 fields - 11/11 fields
- ✅ Stage moved to Briefed
- ✅ Creative route stored against the opportunity

![01-enquiry-form.png](acceptance/01-enquiry-form.png)
![01-brief-saved.png](acceptance/01-brief-saved.png)

## 2. Invite a supplier, complete onboarding, and use their rates to cost two proposal options

- ✅ Invitation created with a private onboarding link - http://localhost:3000/invite/…
- ✅ Supplier set a password and landed in the supplier portal
- ✅ Onboarding submitted for review - pending
- ✅ Procurement approved the supplier
- ✅ Supplier's own rates are on file - Scented garden installation (per sqm) AED 1200.00; Floral styling crew AED 3800.00
- ✅ Option A costed from the new supplier's rates - 6 lines, 2 from Atelier Bloom
- ✅ Option B costed (compact version using the same supplier rates)
- ✅ Every costing change is recorded with who and when - 3 history entries

![02-supplier-invited.png](acceptance/02-supplier-invited.png)
![02-supplier-onboarding.png](acceptance/02-supplier-onboarding.png)
![02-costing-option-a.png](acceptance/02-costing-option-a.png)
![02-costing-options-compared.png](acceptance/02-costing-options-compared.png)

## 3. Publish a branded web proposal and export its PDF; verify pricing matches, and check mobile and PDF layout

- ✅ Client contact invited to the portal
- ✅ Proposal created from the Heatmap template, pre-filled from the brief
- ✅ Render uploaded to the proposal as a private file
- ✅ Version 1 issued as a frozen snapshot
- ✅ Web proposal shows option A total AED 353,850
- ✅ Web proposal shows option B total AED 259,350
- ✅ PDF exported - 1297 KB
- ✅ PDF shows option A total AED 353,850 and ex-VAT AED 337,000
- ✅ PDF shows option B total AED 259,350 and ex-VAT AED 247,000
- ✅ PDF has one A4 landscape page per proposal page - 13 pages for 13 sections
- ✅ No supplier names, costs or margins in the web proposal or PDF
- ✅ Snapshot data has no cost fields at all
- ✅ Mobile layout fits a 390 px phone without sideways scrolling - overflow 0px

![03-proposal-studio.png](acceptance/03-proposal-studio.png)
![03-web-proposal.png](acceptance/03-web-proposal.png)
![03-pdf-page-01.png](acceptance/03-pdf-page-01.png)
![03-web-proposal-mobile.png](acceptance/03-web-proposal-mobile.png)

## 4. Client approves one option of a specific version; a second client can't reach the proposal or its files

- ✅ Client accepted the invitation into the client portal
- ✅ Approval recorded against version 1, option A, by the named approver, with timestamp - Aisha Malik, v1, option A, 2026-12-02T12:42:37.655Z
- ✅ Approval written to the audit log - Aisha Malik approved AH-P-0002 v1 option A
- ✅ Opportunity marked Won
- ✅ Second client gets 404 on the proposal page - HTTP 404
- ✅ Second client gets 404 on the PDF
- ✅ Second client gets 404 on the uploaded render file
- ✅ Second client gets 404 on the internal web proposal link - HTTP 404
- ✅ Second client's portal lists none of Halo's proposals

![04-client-approved.png](acceptance/04-client-approved.png)
![04-second-client-blocked.png](acceptance/04-second-client-blocked.png)

## 5. Convert the approved proposal to a project; scope, budget and dates carry over; retries create one project

- ✅ Double-click plus five simultaneous retries leave exactly one project - 1 project, retries returned 1 id
- ✅ Budget baseline equals the approved option (sell ex VAT) - AED 337,000 vs AED 337,000
- ✅ Baseline cost equals the costing frozen at issue
- ✅ Event date carried over and locked
- ✅ Scope and selected option carried over
- ✅ Client contacts carried over

![05-project-created.png](acceptance/05-project-created.png)

## 6. Apply a production template; dated tasks appear in the project calendar, company calendar and the assignee's My Work

- ✅ Template preview shows dates before anything is saved
- ✅ All template tasks scheduled with dates - 24 tasks
- ✅ No task due on a Saturday or Sunday
- ✅ "Run of show and call sheets" appears in the project calendar on 2027-02-26
- ✅ It appears in the company calendar
- ✅ It appears in the assignee's My Work (rania@aristotlehouse.demo)
- ✅ It appears in the assignee's own calendar

![06-template-preview.png](acceptance/06-template-preview.png)
![06-project-calendar.png](acceptance/06-project-calendar.png)
![06-company-calendar.png](acceptance/06-company-calendar.png)
![06-my-work.png](acceptance/06-my-work.png)

## 7. Revise the costing: the issued proposal, PDF and approval history are preserved; suppliers see only their own records

- ✅ Costing revised (new estimate revision recorded) - revision 5
- ✅ Issued version snapshot is byte-for-byte unchanged
- ✅ Re-exported PDF still shows the approved price - AED 353,850
- ✅ Approval history intact
- ✅ Project baseline unchanged by the later costing edit
- ✅ New supplier sees their own record
- ✅ Supplier can't open the internal supplier directory - landed on /supplier
- ✅ Supplier can download their own licence document
- ✅ Supplier can't open the client proposal or PDF
- ✅ Supplier can't export the supplier list
- ✅ A different supplier gets 404 on Atelier Bloom's licence document
- ✅ A different supplier's portal shows only their own company

![07-other-supplier-portal.png](acceptance/07-other-supplier-portal.png)

## 8. Creative review: client pins comments on a design and a video, requests changes, then approves the revised version

- ✅ Design uploaded and shared with the client as version 1
- ✅ Video uploaded and shared
- ✅ Client home shows creative waiting for review
- ✅ Client can't see the team's internal note
- ✅ Pinned comment saved at the clicked spot on the design - x 79.9%, y 20.0%
- ✅ Client requested changes on version 1
- ✅ Video comment saved with its timestamp and frame position - at 3.50s
- ✅ Second client gets 404 on the creative asset
- ✅ Second client gets 404 on the design file
- ✅ Team sees the client's pinned comment and the change request
- ✅ Comment marked resolved
- ✅ Version 2 uploaded and shared; version 1 kept in history
- ✅ Client approved version 2 and the decision is recorded against that version
- ✅ Approval written to the audit log

![08-client-design-pin.png](acceptance/08-client-design-pin.png)
![08-client-video-comment.png](acceptance/08-client-video-comment.png)
![08-team-version-2.png](acceptance/08-team-version-2.png)
![08-client-approved-v2.png](acceptance/08-client-approved-v2.png)
