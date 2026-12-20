import {
  pgEnum,
  pgTable,
  serial,
  text,
  boolean,
  integer,
  numeric,
  timestamp,
  date,
  jsonb,
  uniqueIndex,
  index,
} from 'drizzle-orm/pg-core';

export const userRoleEnum = pgEnum('user_role', [
  'ADMIN',
  'CHAIR',
  'TREASURER',
  'SECRETARY',
  'MEMBER',
]);

export const memberStatusEnum = pgEnum('member_status', ['ACTIVE', 'INACTIVE']);

export const cashAccountTypeEnum = pgEnum('cash_account_type', ['CASH', 'BANK']);

export const categoryKindEnum = pgEnum('category_kind', ['INCOME', 'EXPENSE']);

export const duesCadenceEnum = pgEnum('dues_cadence', ['WEEKLY', 'MONTHLY', 'CUSTOM']);

export const duesInvoiceStatusEnum = pgEnum('dues_invoice_status', ['OPEN', 'PARTIAL', 'PAID']);

export const transactionTypeEnum = pgEnum('transaction_type', [
  'OPENING_BALANCE',
  'INCOME',
  'EXPENSE',
  'TRANSFER',
  'REVERSAL',
]);

export const incomeSourceEnum = pgEnum('income_source', ['INC-001', 'INC-002', 'INC-003']);

export const transactionStatusEnum = pgEnum('transaction_status', [
  'PENDING',
  'APPROVED',
  'REJECTED',
  'VOIDED',
]);

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  fullName: text('full_name').notNull().default('Pengguna'),
  role: userRoleEnum('role').notNull().default('MEMBER'),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const members = pgTable('members', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .unique()
    .references(() => users.id, { onDelete: 'set null' }),
  memberCode: text('member_code').notNull().unique(),
  fullName: text('full_name').notNull(),
  phone: text('phone'),
  address: text('address'),
  joinedDate: date('joined_date').notNull(),
  status: memberStatusEnum('status').notNull().default('ACTIVE'),
  notes: text('notes'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const cashAccounts = pgTable('cash_accounts', {
  id: serial('id').primaryKey(),
  name: text('name').notNull().unique(),
  type: cashAccountTypeEnum('type').notNull(),
  bankName: text('bank_name'),
  accountNumber: text('account_number'),
  accountHolder: text('account_holder'),
  description: text('description'),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const transactionCategories = pgTable(
  'transaction_categories',
  {
    id: serial('id').primaryKey(),
    name: text('name').notNull(),
    kind: categoryKindEnum('kind').notNull(),
    sourceCode: incomeSourceEnum('source_code'),
    description: text('description'),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => ({
    kindNameIdx: uniqueIndex('transaction_categories_kind_name_idx').on(table.kind, table.name),
  }),
);

export const contributors = pgTable('contributors', {
  id: serial('id').primaryKey(),
  name: text('name').notNull().unique(),
  contactPerson: text('contact_person'),
  phone: text('phone'),
  address: text('address'),
  notes: text('notes'),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const duesPeriods = pgTable('dues_periods', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  cadence: duesCadenceEnum('cadence').notNull().default('MONTHLY'),
  amount: numeric('amount', { precision: 15, scale: 2 }).notNull(),
  dueDate: date('due_date').notNull(),
  allowPartial: boolean('allow_partial').notNull().default(true),
  notes: text('notes'),
  createdById: integer('created_by_id')
    .notNull()
    .references(() => users.id),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const duesInvoices = pgTable(
  'dues_invoices',
  {
    id: serial('id').primaryKey(),
    invoiceCode: text('invoice_code').notNull().unique(),
    memberId: integer('member_id')
      .notNull()
      .references(() => members.id),
    periodId: integer('period_id')
      .notNull()
      .references(() => duesPeriods.id),
    amountSnapshot: numeric('amount_snapshot', { precision: 15, scale: 2 }).notNull(),
    paidAmount: numeric('paid_amount', { precision: 15, scale: 2 }).notNull().default('0.00'),
    status: duesInvoiceStatusEnum('status').notNull().default('OPEN'),
    dueDate: date('due_date').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => ({
    memberPeriodUnique: uniqueIndex('dues_invoices_member_period_idx').on(
      table.memberId,
      table.periodId,
    ),
  }),
);

export const transactions = pgTable(
  'transactions',
  {
    id: serial('id').primaryKey(),
    txCode: text('tx_code').notNull().unique(),
    type: transactionTypeEnum('type').notNull(),
    incomeSource: incomeSourceEnum('income_source'),
    status: transactionStatusEnum('status').notNull().default('PENDING'),
    txDate: date('tx_date').notNull(),
    amount: numeric('amount', { precision: 15, scale: 2 }).notNull(),
    accountId: integer('account_id').references(() => cashAccounts.id),
    transferFromAccountId: integer('transfer_from_account_id').references(() => cashAccounts.id),
    transferToAccountId: integer('transfer_to_account_id').references(() => cashAccounts.id),
    categoryId: integer('category_id').references(() => transactionCategories.id),
    contributorId: integer('contributor_id').references(() => contributors.id),
    reversalOfTransactionId: integer('reversal_of_transaction_id'),
    description: text('description').notNull(),
    referenceNumber: text('reference_number'),
    idempotencyKey: text('idempotency_key').unique(),
    createdById: integer('created_by_id')
      .notNull()
      .references(() => users.id),
    approvedById: integer('approved_by_id').references(() => users.id),
    approvedAt: timestamp('approved_at'),
    decisionNotes: text('decision_notes'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => ({
    txDateIdx: index('transactions_date_idx').on(table.txDate),
    statusIdx: index('transactions_status_idx').on(table.status),
    typeIdx: index('transactions_type_idx').on(table.type),
    reversalRefIdx: index('transactions_reversal_ref_idx').on(table.reversalOfTransactionId),
  }),
);

export const duesPayments = pgTable(
  'dues_payments',
  {
    id: serial('id').primaryKey(),
    transactionId: integer('transaction_id')
      .notNull()
      .references(() => transactions.id),
    invoiceId: integer('invoice_id')
      .notNull()
      .references(() => duesInvoices.id),
    allocatedAmount: numeric('allocated_amount', { precision: 15, scale: 2 }).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => ({
    txInvoiceUnique: uniqueIndex('dues_payments_tx_invoice_idx').on(
      table.transactionId,
      table.invoiceId,
    ),
  }),
);

export const wasteSales = pgTable('waste_sales', {
  id: serial('id').primaryKey(),
  transactionId: integer('transaction_id')
    .notNull()
    .unique()
    .references(() => transactions.id),
  saleNotes: text('sale_notes'),
  buyerName: text('buyer_name'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const transactionAttachments = pgTable('transaction_attachments', {
  id: serial('id').primaryKey(),
  transactionId: integer('transaction_id')
    .notNull()
    .references(() => transactions.id),
  fileName: text('file_name').notNull(),
  mimeType: text('mime_type').notNull(),
  sizeBytes: integer('size_bytes').notNull(),
  storageKey: text('storage_key').notNull().unique(),
  uploadedById: integer('uploaded_by_id')
    .notNull()
    .references(() => users.id),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const transactionStatusHistory = pgTable(
  'transaction_status_history',
  {
    id: serial('id').primaryKey(),
    transactionId: integer('transaction_id')
      .notNull()
      .references(() => transactions.id),
    fromStatus: transactionStatusEnum('from_status'),
    toStatus: transactionStatusEnum('to_status').notNull(),
    changedById: integer('changed_by_id')
      .notNull()
      .references(() => users.id),
    note: text('note'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => ({
    txIdx: index('tx_status_history_tx_idx').on(table.transactionId),
  }),
);

export const reportPublications = pgTable('report_publications', {
  id: serial('id').primaryKey(),
  pubCode: text('pub_code').notNull().unique(),
  title: text('title').notNull(),
  periodStart: date('period_start').notNull(),
  periodEnd: date('period_end').notNull(),
  summaryJson: jsonb('summary_json').notNull(),
  isPublished: boolean('is_published').notNull().default(false),
  publishedById: integer('published_by_id')
    .notNull()
    .references(() => users.id),
  publishedAt: timestamp('published_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const orgSettings = pgTable('org_settings', {
  id: serial('id').primaryKey(),
  key: text('key').notNull().unique(),
  valueJson: jsonb('value_json').notNull(),
  updatedById: integer('updated_by_id').references(() => users.id),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const reconciliationRecords = pgTable('reconciliation_records', {
  id: serial('id').primaryKey(),
  accountId: integer('account_id')
    .notNull()
    .references(() => cashAccounts.id),
  reconcileDate: date('reconcile_date').notNull(),
  systemBalance: numeric('system_balance', { precision: 15, scale: 2 }).notNull(),
  physicalBalance: numeric('physical_balance', { precision: 15, scale: 2 }).notNull(),
  difference: numeric('difference', { precision: 15, scale: 2 }).notNull(),
  notes: text('notes'),
  checkedById: integer('checked_by_id')
    .notNull()
    .references(() => users.id),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const auditLogs = pgTable(
  'audit_logs',
  {
    id: serial('id').primaryKey(),
    actorUserId: integer('actor_user_id').references(() => users.id),
    action: text('action').notNull(),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id').notNull(),
    summary: text('summary').notNull(),
    beforeJson: jsonb('before_json'),
    afterJson: jsonb('after_json'),
    ipAddress: text('ip_address'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => ({
    entityIdx: index('audit_logs_entity_idx').on(table.entityType, table.entityId),
    createdAtIdx: index('audit_logs_created_at_idx').on(table.createdAt),
  }),
);
