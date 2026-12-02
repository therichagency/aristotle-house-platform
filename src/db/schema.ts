import {
  pgTable, uuid, text, timestamp, boolean, integer, numeric, jsonb, date, pgEnum,
  uniqueIndex, index,
} from "drizzle-orm/pg-core";

const id = () => uuid("id").primaryKey().defaultRandom();
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () => timestamp("updated_at", { withTimezone: true }).notNull().defaultNow();
const money = (name: string) => numeric(name, { precision: 16, scale: 2 });
const qty = (name: string) => numeric(name, { precision: 16, scale: 4 });

/* ---------- Organisation, users, sessions ---------- */

export const userKind = pgEnum("user_kind", ["internal", "client", "supplier"]);
export const internalRole = pgEnum("internal_role", [
  "admin", "sales", "account_manager", "creative", "producer", "procurement", "finance",
]);

export const organisations = pgTable("organisations", {
  id: id(),
  name: text("name").notNull(),
  settings: jsonb("settings").$type<OrgSettings>().notNull(),
  createdAt: createdAt(),
});

export type OrgSettings = {
  currency: string;
  currencies: string[];
  taxName: string;
  taxRatePct: string;
  timezone: string;
  lowMarginPct: string;
  maxDiscountPct: string;
  numbering: { proposal: string; project: string };
  /** Value of 1 unit of each currency in the org currency, e.g. { SAR: "0.98", USD: "3.6725" } */
  fxRates?: Record<string, string>;
  brand: {
    name: string;
    wordmark: string;
    colours: Record<string, string>;
    displayFont: string;
    textFont: string;
    proposalFooter: string;
  };
};

export const users = pgTable("users", {
  id: id(),
  email: text("email").notNull(),
  name: text("name").notNull(),
  passwordHash: text("password_hash"),
  kind: userKind("kind").notNull(),
  role: internalRole("role"),
  title: text("title"),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: createdAt(),
}, (t) => [uniqueIndex("users_email_uq").on(t.email)]);

export const sessions = pgTable("sessions", {
  id: text("id").primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: createdAt(),
});

export const invitations = pgTable("invitations", {
  id: id(),
  token: text("token").notNull(),
  email: text("email").notNull(),
  name: text("name").notNull(),
  kind: userKind("kind").notNull(),
  supplierId: uuid("supplier_id"),
  contactId: uuid("contact_id"),
  invitedBy: uuid("invited_by").references(() => users.id),
  acceptedAt: timestamp("accepted_at", { withTimezone: true }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
  createdAt: createdAt(),
}, (t) => [uniqueIndex("invitations_token_uq").on(t.token)]);

/* ---------- CRM ---------- */

export const accountKind = pgEnum("account_kind", ["prospect", "client", "agency", "partner"]);

export const accounts = pgTable("accounts", {
  id: id(),
  name: text("name").notNull(),
  kind: accountKind("kind").notNull().default("prospect"),
  parentAccountId: uuid("parent_account_id"),
  industry: text("industry"),
  website: text("website"),
  city: text("city"),
  country: text("country"),
  ownerId: uuid("owner_id").references(() => users.id),
  leadSource: text("lead_source"),
  notes: text("notes"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [index("accounts_name_idx").on(t.name)]);

export const brands = pgTable("brands", {
  id: id(),
  accountId: uuid("account_id").notNull().references(() => accounts.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  guidelinesUrl: text("guidelines_url"),
  createdAt: createdAt(),
});

export const billingEntities = pgTable("billing_entities", {
  id: id(),
  accountId: uuid("account_id").notNull().references(() => accounts.id, { onDelete: "cascade" }),
  legalName: text("legal_name").notNull(),
  trn: text("trn"),
  address: text("address"),
  paymentTermsDays: integer("payment_terms_days").default(30),
  createdAt: createdAt(),
});

export const contacts = pgTable("contacts", {
  id: id(),
  accountId: uuid("account_id").notNull().references(() => accounts.id, { onDelete: "cascade" }),
  userId: uuid("user_id").references(() => users.id),
  name: text("name").notNull(),
  email: text("email"),
  phone: text("phone"),
  title: text("title"),
  isDecisionMaker: boolean("is_decision_maker").notNull().default(false),
  isProcurement: boolean("is_procurement").notNull().default(false),
  createdAt: createdAt(),
}, (t) => [index("contacts_email_idx").on(t.email)]);

export const activities = pgTable("activities", {
  id: id(),
  entityType: text("entity_type").notNull(),
  entityId: uuid("entity_id").notNull(),
  kind: text("kind").notNull(), // note | call | email | meeting | system
  body: text("body").notNull(),
  authorId: uuid("author_id").references(() => users.id),
  occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("activities_entity_idx").on(t.entityType, t.entityId)]);

export const pipelineStages = pgTable("pipeline_stages", {
  id: id(),
  key: text("key").notNull(),
  name: text("name").notNull(),
  sort: integer("sort").notNull(),
  defaultProbability: integer("default_probability").notNull(),
  isWon: boolean("is_won").notNull().default(false),
  isLost: boolean("is_lost").notNull().default(false),
}, (t) => [uniqueIndex("pipeline_stages_key_uq").on(t.key)]);

export const opportunities = pgTable("opportunities", {
  id: id(),
  ref: text("ref").notNull(),
  title: text("title").notNull(),
  accountId: uuid("account_id").notNull().references(() => accounts.id),
  brandId: uuid("brand_id").references(() => brands.id),
  primaryContactId: uuid("primary_contact_id").references(() => contacts.id),
  ownerId: uuid("owner_id").references(() => users.id),
  stageKey: text("stage_key").notNull(),
  source: text("source").notNull().default("inbound"), // inbound | referral | tender | rfp | outbound
  value: money("value").notNull().default("0"),
  currency: text("currency").notNull().default("AED"),
  probability: integer("probability").notNull().default(10),
  expectedCloseDate: date("expected_close_date"),
  pitchDeadline: date("pitch_deadline"),
  eventDate: date("event_date"),
  nextAction: text("next_action"),
  nextActionDue: date("next_action_due"),
  goNoGo: text("go_no_go"), // pending | go | no_go
  goNoGoNote: text("go_no_go_note"),
  winLossReason: text("win_loss_reason"),
  forecastMarginPct: numeric("forecast_margin_pct", { precision: 6, scale: 2 }),
  lastActivityAt: timestamp("last_activity_at", { withTimezone: true }).notNull().defaultNow(),
  closedAt: timestamp("closed_at", { withTimezone: true }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [uniqueIndex("opportunities_ref_uq").on(t.ref)]);

export const briefs = pgTable("briefs", {
  id: id(),
  opportunityId: uuid("opportunity_id").notNull().references(() => opportunities.id, { onDelete: "cascade" }),
  objectives: text("objectives"),
  audience: text("audience"),
  eventFormat: text("event_format"),
  dates: text("dates"),
  venues: text("venues"),
  budget: text("budget"),
  scope: text("scope"),
  deliverables: text("deliverables"),
  brandGuidelines: text("brand_guidelines"),
  clientDependencies: text("client_dependencies"),
  successMeasures: text("success_measures"),
  submittedByUserId: uuid("submitted_by_user_id").references(() => users.id),
  updatedAt: updatedAt(),
}, (t) => [uniqueIndex("briefs_opp_uq").on(t.opportunityId)]);

export const creativeConcepts = pgTable("creative_concepts", {
  id: id(),
  opportunityId: uuid("opportunity_id").notNull().references(() => opportunities.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  summary: text("summary"),
  createdAt: createdAt(),
});

export const files = pgTable("files", {
  id: id(),
  ownerType: text("owner_type").notNull(),
  ownerId: uuid("owner_id").notNull(),
  name: text("name").notNull(),
  contentType: text("content_type").notNull(),
  size: integer("size").notNull(),
  storageKey: text("storage_key").notNull(),
  visibility: text("visibility").notNull().default("internal"), // internal | client | supplier
  uploadedBy: uuid("uploaded_by").references(() => users.id),
  createdAt: createdAt(),
}, (t) => [index("files_owner_idx").on(t.ownerType, t.ownerId)]);

/* ---------- Suppliers ---------- */

export const supplierStatus = pgEnum("supplier_status", ["invited", "pending", "approved", "suspended"]);

export const suppliers = pgTable("suppliers", {
  id: id(),
  name: text("name").notNull(),
  status: supplierStatus("status").notNull().default("invited"),
  categories: jsonb("categories").$type<string[]>().notNull().default([]),
  coverage: jsonb("coverage").$type<string[]>().notNull().default([]),
  capabilities: text("capabilities"),
  website: text("website"),
  phone: text("phone"),
  email: text("email"),
  tradeLicenceNo: text("trade_licence_no"),
  tradeLicenceExpiry: date("trade_licence_expiry"),
  insuranceProvider: text("insurance_provider"),
  insuranceExpiry: date("insurance_expiry"),
  references: text("references"),
  portfolioUrl: text("portfolio_url"),
  performanceScore: numeric("performance_score", { precision: 3, scale: 1 }),
  internalNotes: text("internal_notes"),
  onboardingSubmittedAt: timestamp("onboarding_submitted_at", { withTimezone: true }),
  approvedAt: timestamp("approved_at", { withTimezone: true }),
  approvedBy: uuid("approved_by").references(() => users.id),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const supplierUsers = pgTable("supplier_users", {
  id: id(),
  supplierId: uuid("supplier_id").notNull().references(() => suppliers.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
}, (t) => [uniqueIndex("supplier_users_uq").on(t.supplierId, t.userId)]);

export const supplierRates = pgTable("supplier_rates", {
  id: id(),
  supplierId: uuid("supplier_id").notNull().references(() => suppliers.id, { onDelete: "cascade" }),
  category: text("category").notNull(),
  description: text("description").notNull(),
  unit: text("unit").notNull(), // day | half_day | item | sqm | hour | lump_sum
  rate: money("rate").notNull(),
  currency: text("currency").notNull().default("AED"),
  validTo: date("valid_to"),
  createdAt: createdAt(),
});

/* ---------- Rate cards and budget templates ---------- */

export const rateCardItems = pgTable("rate_card_items", {
  id: id(),
  category: text("category").notNull(),
  description: text("description").notNull(),
  unit: text("unit").notNull(),
  costRate: money("cost_rate").notNull(),
  defaultMarkupPct: numeric("default_markup_pct", { precision: 6, scale: 2 }).notNull().default("0"),
  isFee: boolean("is_fee").notNull().default(false),
  isActive: boolean("is_active").notNull().default(true),
});

export const budgetTemplates = pgTable("budget_templates", {
  id: id(),
  name: text("name").notNull(),
  lines: jsonb("lines").$type<{ category: string; description: string; unit: string; quantity: string; days: string; unitCost: string; markupPct: string; isPassThrough?: boolean; isFee?: boolean }[]>().notNull(),
});

/* ---------- Estimates (costing) ---------- */

export const estimates = pgTable("estimates", {
  id: id(),
  opportunityId: uuid("opportunity_id").notNull().references(() => opportunities.id, { onDelete: "cascade" }),
  currency: text("currency").notNull().default("AED"),
  taxRatePct: numeric("tax_rate_pct", { precision: 6, scale: 3 }).notNull().default("5"),
  contingencyPct: numeric("contingency_pct", { precision: 6, scale: 2 }).notNull().default("0"),
  revision: integer("revision").notNull().default(1),
  updatedBy: uuid("updated_by").references(() => users.id),
  updatedAt: updatedAt(),
  createdAt: createdAt(),
}, (t) => [uniqueIndex("estimates_opp_uq").on(t.opportunityId)]);

export const estimateOptions = pgTable("estimate_options", {
  id: id(),
  estimateId: uuid("estimate_id").notNull().references(() => estimates.id, { onDelete: "cascade" }),
  key: text("key").notNull(), // A, B, C
  name: text("name").notNull(),
  summary: text("summary"),
  discountPct: numeric("discount_pct", { precision: 6, scale: 2 }).notNull().default("0"),
  sort: integer("sort").notNull().default(0),
  isRecommended: boolean("is_recommended").notNull().default(false),
});

export const estimateLines = pgTable("estimate_lines", {
  id: id(),
  optionId: uuid("option_id").notNull().references(() => estimateOptions.id, { onDelete: "cascade" }),
  category: text("category").notNull(),
  description: text("description").notNull(),
  supplierId: uuid("supplier_id").references(() => suppliers.id),
  supplierRateId: uuid("supplier_rate_id").references(() => supplierRates.id),
  rateCardItemId: uuid("rate_card_item_id").references(() => rateCardItems.id),
  unit: text("unit").notNull().default("item"),
  quantity: qty("quantity").notNull().default("1"),
  days: qty("days").notNull().default("1"),
  unitCost: money("unit_cost").notNull().default("0"),
  overtimeCost: money("overtime_cost").notNull().default("0"),
  markupPct: numeric("markup_pct", { precision: 7, scale: 2 }).notNull().default("0"),
  isPassThrough: boolean("is_pass_through").notNull().default(false),
  isFee: boolean("is_fee").notNull().default(false),
  isTaxable: boolean("is_taxable").notNull().default(true),
  clientDescription: text("client_description"),
  internalNote: text("internal_note"),
  sort: integer("sort").notNull().default(0),
});

export const estimateChanges = pgTable("estimate_changes", {
  id: id(),
  estimateId: uuid("estimate_id").notNull().references(() => estimates.id, { onDelete: "cascade" }),
  userId: uuid("user_id").references(() => users.id),
  summary: text("summary").notNull(),
  detail: jsonb("detail"),
  at: createdAt(),
});

export const approvalRequests = pgTable("approval_requests", {
  id: id(),
  kind: text("kind").notNull(), // low_margin | discount
  entityType: text("entity_type").notNull(),
  entityId: uuid("entity_id").notNull(),
  fingerprint: text("fingerprint").notNull(), // hash of the commercial numbers approved
  reason: text("reason").notNull(),
  status: text("status").notNull().default("pending"), // pending | approved | rejected
  requestedBy: uuid("requested_by").references(() => users.id),
  decidedBy: uuid("decided_by").references(() => users.id),
  decidedAt: timestamp("decided_at", { withTimezone: true }),
  note: text("note"),
  createdAt: createdAt(),
});

/* ---------- Proposals ---------- */

export const proposalTemplates = pgTable("proposal_templates", {
  id: id(),
  name: text("name").notNull(),
  theme: text("theme").notNull().default("ink"), // ink | bone
  description: text("description"),
  defaultSections: jsonb("default_sections").$type<{ layout: string; heading: string; body?: string; kicker?: string; items?: { title: string; text?: string; date?: string }[] }[]>().notNull(),
});

export const proposals = pgTable("proposals", {
  id: id(),
  ref: text("ref").notNull(),
  opportunityId: uuid("opportunity_id").notNull().references(() => opportunities.id, { onDelete: "cascade" }),
  templateId: uuid("template_id").references(() => proposalTemplates.id),
  title: text("title").notNull(),
  subtitle: text("subtitle"),
  theme: text("theme").notNull().default("ink"),
  heroImageFileId: uuid("hero_image_file_id"),
  pricingDisplay: text("pricing_display").notNull().default("grouped"), // single | grouped | itemised
  validUntil: date("valid_until"),
  paymentTerms: text("payment_terms"),
  assumptions: text("assumptions"),
  status: text("status").notNull().default("draft"), // draft | issued | approved
  currentVersionId: uuid("current_version_id"),
  createdBy: uuid("created_by").references(() => users.id),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [uniqueIndex("proposals_ref_uq").on(t.ref), uniqueIndex("proposals_opp_uq").on(t.opportunityId)]);

export const proposalSections = pgTable("proposal_sections", {
  id: id(),
  proposalId: uuid("proposal_id").notNull().references(() => proposals.id, { onDelete: "cascade" }),
  layout: text("layout").notNull(),
  heading: text("heading").notNull(),
  kicker: text("kicker"),
  body: text("body"),
  items: jsonb("items").$type<{ title: string; text?: string; date?: string }[]>(),
  imageFileIds: jsonb("image_file_ids").$type<string[]>().notNull().default([]),
  sort: integer("sort").notNull(),
  isHidden: boolean("is_hidden").notNull().default(false),
});

export const proposalVersions = pgTable("proposal_versions", {
  id: id(),
  proposalId: uuid("proposal_id").notNull().references(() => proposals.id, { onDelete: "cascade" }),
  number: integer("number").notNull(),
  status: text("status").notNull().default("issued"), // issued | superseded | approved | revision_requested
  snapshot: jsonb("snapshot").notNull(),
  // internal-only: costs and suppliers for the options issued. Never sent to client pages, PDFs or APIs.
  internalSnapshot: jsonb("internal_snapshot").$type<InternalVersionSnapshot>(),
  estimateRevision: integer("estimate_revision").notNull(),
  issuedBy: uuid("issued_by").references(() => users.id),
  issuedAt: timestamp("issued_at", { withTimezone: true }).notNull().defaultNow(),
  supersededAt: timestamp("superseded_at", { withTimezone: true }),
  revisionNote: text("revision_note"),
  idempotencyKey: text("idempotency_key"),
}, (t) => [
  uniqueIndex("proposal_versions_num_uq").on(t.proposalId, t.number),
  uniqueIndex("proposal_versions_idem_uq").on(t.idempotencyKey),
]);

export type InternalVersionSnapshot = {
  options: { key: string; name: string; totals: Record<string, unknown>; lines: { category: string; description: string; supplierId: string | null; cost: string; sell: string; isPassThrough: boolean; isFee: boolean }[] }[];
};

export const proposalRecipients = pgTable("proposal_recipients", {
  id: id(),
  versionId: uuid("version_id").notNull().references(() => proposalVersions.id, { onDelete: "cascade" }),
  contactId: uuid("contact_id").notNull().references(() => contacts.id),
  canApprove: boolean("can_approve").notNull().default(true),
  firstViewedAt: timestamp("first_viewed_at", { withTimezone: true }),
}, (t) => [uniqueIndex("proposal_recipients_uq").on(t.versionId, t.contactId)]);

export const proposalApprovals = pgTable("proposal_approvals", {
  id: id(),
  versionId: uuid("version_id").notNull().references(() => proposalVersions.id),
  optionKey: text("option_key").notNull(),
  contactId: uuid("contact_id").notNull().references(() => contacts.id),
  userId: uuid("user_id").notNull().references(() => users.id),
  approverName: text("approver_name").notNull(),
  comment: text("comment"),
  ip: text("ip"),
  userAgent: text("user_agent"),
  approvedAt: timestamp("approved_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("proposal_approvals_version_uq").on(t.versionId)]);

export const proposalComments = pgTable("proposal_comments", {
  id: id(),
  versionId: uuid("version_id").notNull().references(() => proposalVersions.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => users.id),
  kind: text("kind").notNull().default("comment"), // comment | revision_request
  body: text("body").notNull(),
  createdAt: createdAt(),
});

/* ---------- Projects ---------- */

export const projects = pgTable("projects", {
  id: id(),
  ref: text("ref").notNull(),
  name: text("name").notNull(),
  accountId: uuid("account_id").notNull().references(() => accounts.id),
  opportunityId: uuid("opportunity_id").references(() => opportunities.id),
  sourceProposalVersionId: uuid("source_proposal_version_id").references(() => proposalVersions.id),
  selectedOptionKey: text("selected_option_key"),
  ownerId: uuid("owner_id").references(() => users.id),
  phase: text("phase").notNull().default("planning"), // planning | production | live | reconciliation | closed
  scopeSummary: text("scope_summary"),
  startDate: date("start_date"),
  endDate: date("end_date"),
  currency: text("currency").notNull().default("AED"),
  templateAppliedId: uuid("template_applied_id"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [
  uniqueIndex("projects_ref_uq").on(t.ref),
  uniqueIndex("projects_source_version_uq").on(t.sourceProposalVersionId),
]);

export const projectMembers = pgTable("project_members", {
  id: id(),
  projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => users.id),
  role: text("role").notNull(), // owner | producer | account_manager | creative | procurement | finance
}, (t) => [uniqueIndex("project_members_uq").on(t.projectId, t.userId)]);

export const projectContacts = pgTable("project_contacts", {
  id: id(),
  projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  contactId: uuid("contact_id").notNull().references(() => contacts.id),
}, (t) => [uniqueIndex("project_contacts_uq").on(t.projectId, t.contactId)]);

export const venues = pgTable("venues", {
  id: id(),
  name: text("name").notNull(),
  city: text("city"),
  address: text("address"),
  capacity: integer("capacity"),
  loadingAccess: text("loading_access"),
  notes: text("notes"),
});

export const projectEvents = pgTable("project_events", {
  id: id(),
  projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  venueId: uuid("venue_id").references(() => venues.id),
  city: text("city"),
  startAt: timestamp("start_at", { withTimezone: true }).notNull(),
  endAt: timestamp("end_at", { withTimezone: true }).notNull(),
  timezone: text("timezone").notNull().default("Asia/Dubai"),
  isDateLocked: boolean("is_date_locked").notNull().default(true),
});

export const workstreams = pgTable("workstreams", {
  id: id(),
  projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  key: text("key").notNull(),
  name: text("name").notNull(),
  sort: integer("sort").notNull().default(0),
}, (t) => [uniqueIndex("workstreams_uq").on(t.projectId, t.key)]);

export const milestones = pgTable("milestones", {
  id: id(),
  projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  eventId: uuid("event_id").references(() => projectEvents.id, { onDelete: "set null" }),
  key: text("key").notNull(), // client_signoff | artwork_to_print | supplier_award | fabrication | testing | load_in | rehearsal | doors_open | breakdown | closeout
  name: text("name").notNull(),
  date: date("date").notNull(),
  isFixed: boolean("is_fixed").notNull().default(false),
  isClientVisible: boolean("is_client_visible").notNull().default(false),
  status: text("status").notNull().default("upcoming"), // upcoming | done | at_risk
});

export const tasks = pgTable("tasks", {
  id: id(),
  projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  eventId: uuid("event_id").references(() => projectEvents.id, { onDelete: "set null" }),
  parentTaskId: uuid("parent_task_id"),
  workstreamKey: text("workstream_key").notNull(),
  title: text("title").notNull(),
  description: text("description"),
  status: text("status").notNull().default("todo"), // todo | in_progress | blocked | done
  priority: text("priority").notNull().default("normal"), // low | normal | high | urgent
  assigneeId: uuid("assignee_id").references(() => users.id),
  startDate: date("start_date"),
  dueDate: date("due_date"),
  estimateHours: numeric("estimate_hours", { precision: 7, scale: 2 }),
  anchorMilestoneKey: text("anchor_milestone_key"),
  offsetDays: integer("offset_days"),
  templateTaskKey: text("template_task_key"),
  checklist: jsonb("checklist").$type<{ text: string; done: boolean }[]>().notNull().default([]),
  sort: integer("sort").notNull().default(0),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [
  index("tasks_project_idx").on(t.projectId),
  index("tasks_assignee_idx").on(t.assigneeId),
  uniqueIndex("tasks_template_uq").on(t.projectId, t.templateTaskKey),
]);

export const taskComments = pgTable("task_comments", {
  id: id(),
  taskId: uuid("task_id").notNull().references(() => tasks.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => users.id),
  body: text("body").notNull(),
  createdAt: createdAt(),
});

export const projectBudgetLines = pgTable("project_budget_lines", {
  id: id(),
  projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  category: text("category").notNull(),
  description: text("description").notNull(),
  supplierId: uuid("supplier_id").references(() => suppliers.id),
  baselineCost: money("baseline_cost").notNull(),
  baselineSell: money("baseline_sell").notNull(),
  committedCost: money("committed_cost").notNull().default("0"),
  actualCost: money("actual_cost").notNull().default("0"),
  forecastCost: money("forecast_cost").notNull(),
  isPassThrough: boolean("is_pass_through").notNull().default(false),
  isFee: boolean("is_fee").notNull().default(false),
  sort: integer("sort").notNull().default(0),
});

export const projectTemplates = pgTable("project_templates", {
  id: id(),
  key: text("key").notNull(),
  name: text("name").notNull(),
  kind: text("kind").notNull(), // activation | exhibition | pop_up | multi_city
  description: text("description"),
  milestones: jsonb("milestones").$type<TemplateMilestone[]>().notNull(),
  tasks: jsonb("tasks").$type<TemplateTask[]>().notNull(),
}, (t) => [uniqueIndex("project_templates_key_uq").on(t.key)]);

export type TemplateMilestone = { key: string; name: string; anchor: string; offsetDays: number; clientVisible?: boolean };
export type TemplateTask = {
  key: string; title: string; workstream: string; anchor: string; offsetDays: number;
  durationDays?: number; assigneeRole?: string; priority?: string; checklist?: string[];
};

export const calendarItems = pgTable("calendar_items", {
  id: id(),
  projectId: uuid("project_id").references(() => projects.id, { onDelete: "cascade" }),
  venueId: uuid("venue_id").references(() => venues.id),
  userId: uuid("user_id").references(() => users.id),
  kind: text("kind").notNull(), // venue_hold | crew_booking | meeting
  title: text("title").notNull(),
  status: text("status").notNull().default("provisional"), // provisional | confirmed | released
  startAt: timestamp("start_at", { withTimezone: true }).notNull(),
  endAt: timestamp("end_at", { withTimezone: true }).notNull(),
  allDay: boolean("all_day").notNull().default(false),
  holdExpiresAt: timestamp("hold_expires_at", { withTimezone: true }),
  createdAt: createdAt(),
});

/* ---------- Platform ---------- */

export const auditLog = pgTable("audit_log", {
  id: id(),
  actorId: uuid("actor_id").references(() => users.id),
  action: text("action").notNull(),
  entityType: text("entity_type").notNull(),
  entityId: uuid("entity_id"),
  summary: text("summary").notNull(),
  data: jsonb("data"),
  at: createdAt(),
}, (t) => [index("audit_entity_idx").on(t.entityType, t.entityId)]);

export const notifications = pgTable("notifications", {
  id: id(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  body: text("body"),
  href: text("href"),
  readAt: timestamp("read_at", { withTimezone: true }),
  createdAt: createdAt(),
});

export const counters = pgTable("counters", {
  key: text("key").primaryKey(),
  value: integer("value").notNull().default(0),
});

/* ---------- Creative review: designs, videos and documents clients comment on and approve ---------- */

export const creativeAssets = pgTable("creative_assets", {
  id: id(),
  projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  kind: text("kind").notNull(), // design | video | document
  category: text("category"), // backdrop, stand design, video edit, artwork, signage...
  description: text("description"),
  status: text("status").notNull().default("draft"), // draft | in_review | changes_requested | approved
  dueDate: date("due_date"),
  currentVersionId: uuid("current_version_id"),
  createdBy: uuid("created_by").references(() => users.id),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [index("creative_assets_project_idx").on(t.projectId)]);

export const creativeVersions = pgTable("creative_versions", {
  id: id(),
  assetId: uuid("asset_id").notNull().references(() => creativeAssets.id, { onDelete: "cascade" }),
  number: integer("number").notNull(),
  fileId: uuid("file_id").notNull().references(() => files.id),
  note: text("note"),
  status: text("status").notNull().default("draft"), // draft | in_review | changes_requested | approved | superseded
  uploadedBy: uuid("uploaded_by").references(() => users.id),
  sharedAt: timestamp("shared_at", { withTimezone: true }),
  sharedBy: uuid("shared_by").references(() => users.id),
  createdAt: createdAt(),
}, (t) => [uniqueIndex("creative_versions_num_uq").on(t.assetId, t.number)]);

export const creativeComments = pgTable("creative_comments", {
  id: id(),
  versionId: uuid("version_id").notNull().references(() => creativeVersions.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => users.id),
  body: text("body").notNull(),
  // pin position as a percentage of the image or video frame, and the video time in seconds
  x: numeric("x", { precision: 6, scale: 3 }),
  y: numeric("y", { precision: 6, scale: 3 }),
  timeSeconds: numeric("time_seconds", { precision: 9, scale: 3 }),
  isInternal: boolean("is_internal").notNull().default(false),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  resolvedBy: uuid("resolved_by").references(() => users.id),
  createdAt: createdAt(),
}, (t) => [index("creative_comments_version_idx").on(t.versionId)]);

export const creativeDecisions = pgTable("creative_decisions", {
  id: id(),
  versionId: uuid("version_id").notNull().references(() => creativeVersions.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => users.id),
  contactId: uuid("contact_id").references(() => contacts.id),
  decision: text("decision").notNull(), // approved | changes_requested
  note: text("note"),
  createdAt: createdAt(),
});


/* ---------- Sales follow-ups: reminders on deals, accounts and contacts ---------- */

export const followUps = pgTable("follow_ups", {
  id: id(),
  entityType: text("entity_type").notNull(), // opportunity | account | contact
  entityId: uuid("entity_id").notNull(),
  title: text("title").notNull(),
  kind: text("kind").notNull().default("call"), // call | email | meeting | todo
  dueDate: date("due_date").notNull(),
  assigneeId: uuid("assignee_id").notNull().references(() => users.id),
  doneAt: timestamp("done_at", { withTimezone: true }),
  createdBy: uuid("created_by").references(() => users.id),
  createdAt: createdAt(),
}, (t) => [index("follow_ups_entity_idx").on(t.entityType, t.entityId), index("follow_ups_assignee_idx").on(t.assigneeId, t.dueDate)]);

/* ---------- Supplier quote requests (RFQ) ---------- */

export type RfqItem = { description: string; unit: string; quantity: string; days: string; notes?: string };
export type RfqResponseLine = { description: string; unit: string; quantity: string; days: string; unitPrice: string };

export const quoteRequests = pgTable("quote_requests", {
  id: id(),
  ref: text("ref").notNull(),
  opportunityId: uuid("opportunity_id").notNull().references(() => opportunities.id, { onDelete: "cascade" }),
  supplierId: uuid("supplier_id").notNull().references(() => suppliers.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  brief: text("brief"),
  category: text("category"),
  items: jsonb("items").$type<RfqItem[]>().notNull().default([]),
  dueDate: date("due_date"),
  status: text("status").notNull().default("sent"), // sent | quoted | declined | accepted | closed
  createdBy: uuid("created_by").references(() => users.id),
  createdAt: createdAt(),
}, (t) => [index("quote_requests_opp_idx").on(t.opportunityId), index("quote_requests_supplier_idx").on(t.supplierId)]);

export const quoteResponses = pgTable("quote_responses", {
  id: id(),
  requestId: uuid("request_id").notNull().references(() => quoteRequests.id, { onDelete: "cascade" }),
  lines: jsonb("lines").$type<RfqResponseLine[]>().notNull().default([]),
  currency: text("currency").notNull().default("AED"),
  total: money("total").notNull().default("0"),
  validUntil: date("valid_until"),
  leadTimeDays: integer("lead_time_days"),
  notes: text("notes"),
  submittedBy: uuid("submitted_by").references(() => users.id),
  submittedAt: timestamp("submitted_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("quote_responses_req_idx").on(t.requestId)]);
