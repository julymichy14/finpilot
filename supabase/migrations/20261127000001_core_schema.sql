-- FinPilot core schema
-- Money: bigint minor units. Exchange rates: numeric. Every user-owned table has RLS.
-- Cross-table references use composite foreign keys (id, user_id) so a row can never point at
-- another user's record, even though FK checks bypass RLS.


-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- profiles & settings
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text check (char_length(display_name) <= 80),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.user_settings (
  user_id uuid primary key references auth.users (id) on delete cascade,
  locale text not null default 'en' check (locale in ('en', 'es')),
  theme text not null default 'system' check (theme in ('light', 'dark', 'system')),
  reporting_currency text not null default 'EUR' check (reporting_currency in ('EUR', 'USD', 'HNL')),
  cash_buffer_minor bigint not null default 50000 check (cash_buffer_minor >= 0),
  month_end_rule text not null default 'last_day' check (month_end_rule in ('last_day', 'next_month_first')),
  weekend_rule text not null default 'none' check (weekend_rule in ('none', 'previous_business_day', 'next_business_day')),
  count_foreign_in_available boolean not null default false,
  timezone text not null default 'Europe/Berlin',
  onboarding_completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- accounts & credit cards
-- ---------------------------------------------------------------------------
create table public.accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  type text not null check (type in ('bank', 'cash', 'credit_card', 'savings')),
  currency text not null check (currency in ('EUR', 'USD', 'HNL')),
  institution text check (char_length(institution) <= 80),
  country text check (country ~ '^[A-Z]{2}$'),
  -- Signed: assets positive, credit card debt negative (liability).
  opening_balance_minor bigint not null default 0,
  opening_balance_date date not null,
  include_in_available boolean not null default true,
  is_emergency_fund boolean not null default false,
  sort_order integer not null default 0,
  notes text check (char_length(notes) <= 1000),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id)
);
create index accounts_user_idx on public.accounts (user_id);

create table public.credit_cards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  account_id uuid not null unique,
  issuing_country text check (issuing_country ~ '^[A-Z]{2}$'),
  credit_limit_minor bigint check (credit_limit_minor > 0),
  personal_limit_minor bigint check (personal_limit_minor > 0),
  statement_day smallint check (statement_day between 1 and 31),
  payment_day smallint check (payment_day between 1 and 31),
  next_payment_date date,
  pays_in_full boolean not null default true,
  payment_account_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  foreign key (account_id, user_id) references public.accounts (id, user_id) on delete cascade,
  foreign key (payment_account_id, user_id) references public.accounts (id, user_id) on delete set null (payment_account_id)
);
create index credit_cards_user_idx on public.credit_cards (user_id);

create table public.credit_card_statements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  credit_card_id uuid not null,
  period_start date not null,
  period_end date not null,
  due_date date not null,
  statement_balance_minor bigint not null,
  minimum_payment_minor bigint check (minimum_payment_minor >= 0),
  paid_minor bigint not null default 0 check (paid_minor >= 0),
  status text not null default 'open' check (status in ('open', 'closed', 'partially_paid', 'paid')),
  reconciled_at timestamptz,
  notes text check (char_length(notes) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  unique (credit_card_id, period_end),
  check (period_end >= period_start and due_date >= period_end),
  foreign key (credit_card_id, user_id) references public.credit_cards (id, user_id) on delete cascade
);
create index cc_statements_user_idx on public.credit_card_statements (user_id, due_date);

-- ---------------------------------------------------------------------------
-- categories
-- ---------------------------------------------------------------------------
create table public.categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind text not null check (kind in ('income', 'expense')),
  -- system_key identifies built-in categories so the UI can translate them.
  system_key text,
  name text not null check (char_length(name) between 1 and 60),
  color text check (color ~ '^#[0-9a-fA-F]{6}$'),
  icon text check (char_length(icon) <= 40),
  is_essential boolean not null default false,
  parent_id uuid,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  unique (user_id, kind, name),
  foreign key (parent_id, user_id) references public.categories (id, user_id) on delete set null (parent_id)
);
create index categories_user_idx on public.categories (user_id);

-- ---------------------------------------------------------------------------
-- recurring transactions & subscriptions
-- ---------------------------------------------------------------------------
create table public.recurring_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind text not null check (kind in ('income', 'expense', 'transfer')),
  name text not null check (char_length(name) between 1 and 80),
  -- Null amount = unknown (forecast treats it as 0 and warns).
  amount_minor bigint check (amount_minor > 0),
  currency text not null check (currency in ('EUR', 'USD', 'HNL')),
  account_id uuid,
  to_account_id uuid,
  category_id uuid,
  payment_method text check (payment_method in ('bank_transfer', 'direct_debit', 'debit_card', 'credit_card', 'cash', 'paypal', 'other')),
  frequency text not null check (frequency in ('once', 'weekly', 'biweekly', 'monthly', 'quarterly', 'yearly')),
  interval_count smallint not null default 1 check (interval_count between 1 and 24),
  day_of_month smallint check (day_of_month between 1 and 31),
  weekday smallint check (weekday between 0 and 6),
  start_date date not null,
  end_date date,
  reliability text not null default 'expected' check (reliability in ('confirmed', 'expected', 'uncertain')),
  is_active boolean not null default true,
  notes text check (char_length(notes) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  check (end_date is null or end_date >= start_date),
  check (kind <> 'transfer' or (to_account_id is not null and to_account_id <> account_id)),
  foreign key (account_id, user_id) references public.accounts (id, user_id) on delete set null (account_id),
  foreign key (to_account_id, user_id) references public.accounts (id, user_id) on delete set null (to_account_id),
  foreign key (category_id, user_id) references public.categories (id, user_id) on delete set null (category_id)
);
create index recurring_user_idx on public.recurring_transactions (user_id);

create table public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  recurring_id uuid not null unique,
  provider text check (char_length(provider) <= 80),
  status text not null default 'active' check (status in ('active', 'paused', 'cancelled', 'trial', 'pending_cancellation')),
  is_essential boolean not null default false,
  trial_end_date date,
  paused_from date,
  paused_until date,
  cancellation_date date,
  cancellation_confirmed boolean not null default false,
  reactivation_date date,
  reactivation_confirmed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  check (paused_until is null or paused_from is null or paused_until >= paused_from),
  foreign key (recurring_id, user_id) references public.recurring_transactions (id, user_id) on delete cascade
);
create index subscriptions_user_idx on public.subscriptions (user_id);

-- ---------------------------------------------------------------------------
-- debts
-- ---------------------------------------------------------------------------
create table public.debts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  creditor text not null check (char_length(creditor) between 1 and 80),
  description text check (char_length(description) <= 500),
  currency text not null check (currency in ('EUR', 'USD', 'HNL')),
  initial_principal_minor bigint not null check (initial_principal_minor > 0),
  -- Annual interest in basis points (0 = interest-free).
  interest_rate_bps integer not null default 0 check (interest_rate_bps between 0 and 100000),
  start_date date not null,
  target_date date,
  status text not null default 'active' check (status in ('active', 'paused', 'paid_off')),
  notes text check (char_length(notes) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id)
);
create index debts_user_idx on public.debts (user_id);

create table public.debt_installments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  debt_id uuid not null,
  sequence integer not null check (sequence >= 1),
  due_date date not null,
  amount_minor bigint not null check (amount_minor > 0),
  paid_minor bigint not null default 0 check (paid_minor >= 0),
  status text not null default 'scheduled' check (status in ('scheduled', 'partially_paid', 'paid', 'skipped')),
  transaction_id uuid,
  confirmed_at timestamptz,
  notes text check (char_length(notes) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  -- An installment is only paid when the user confirmed it or it is linked to a real transaction.
  check (status not in ('paid', 'partially_paid') or transaction_id is not null or confirmed_at is not null),
  foreign key (debt_id, user_id) references public.debts (id, user_id) on delete cascade
);
create index debt_installments_user_idx on public.debt_installments (user_id, due_date);
create index debt_installments_debt_idx on public.debt_installments (debt_id);

-- ---------------------------------------------------------------------------
-- transactions
-- ---------------------------------------------------------------------------
create table public.transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind text not null check (kind in ('income', 'expense', 'transfer', 'refund', 'adjustment', 'debt_repayment')),
  status text not null default 'posted' check (status in ('pending', 'posted', 'refunded', 'disputed')),
  date date not null,
  account_id uuid not null,
  to_account_id uuid,
  -- Original amount and currency as charged.
  amount_minor bigint not null,
  currency text not null check (currency in ('EUR', 'USD', 'HNL')),
  -- Conversion into the account currency.
  fx_rate numeric(20, 10) check (fx_rate > 0),
  fx_date date,
  account_amount_minor bigint not null,
  -- Destination amount for transfers (destination account currency).
  to_amount_minor bigint,
  -- Actual amount the bank settled, when it differs from the estimate.
  settled_amount_minor bigint,
  category_id uuid,
  payment_method text check (payment_method in ('bank_transfer', 'direct_debit', 'debit_card', 'credit_card', 'cash', 'paypal', 'other')),
  merchant text check (char_length(merchant) <= 120),
  description text check (char_length(description) <= 500),
  tags text[] not null default '{}',
  notes text check (char_length(notes) <= 2000),
  tax_relevant boolean not null default false,
  tax_year smallint check (tax_year between 2000 and 2100),
  tax_category text check (char_length(tax_category) <= 60),
  receipt_path text,
  recurring_id uuid,
  occurrence_date date,
  debt_id uuid,
  debt_installment_id uuid,
  principal_minor bigint check (principal_minor >= 0),
  interest_minor bigint check (interest_minor >= 0),
  refund_of_id uuid,
  credit_card_statement_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  check (kind = 'adjustment' or (amount_minor > 0 and account_amount_minor > 0)),
  check (kind <> 'adjustment' or (amount_minor <> 0 and account_amount_minor = amount_minor and fx_rate is null)),
  check (settled_amount_minor is null or kind = 'adjustment' or settled_amount_minor > 0),
  check (
    (kind = 'transfer' and to_account_id is not null and to_account_id <> account_id and to_amount_minor > 0)
    or (kind <> 'transfer' and to_account_id is null and to_amount_minor is null)
  ),
  check (
    (kind = 'debt_repayment' and debt_id is not null and principal_minor is not null and interest_minor is not null
      and principal_minor + interest_minor = amount_minor)
    or kind <> 'debt_repayment'
  ),
  check (recurring_id is null or occurrence_date is not null),
  foreign key (account_id, user_id) references public.accounts (id, user_id),
  foreign key (to_account_id, user_id) references public.accounts (id, user_id),
  foreign key (category_id, user_id) references public.categories (id, user_id) on delete set null (category_id),
  foreign key (recurring_id, user_id) references public.recurring_transactions (id, user_id) on delete set null (recurring_id),
  foreign key (debt_id, user_id) references public.debts (id, user_id),
  foreign key (debt_installment_id, user_id) references public.debt_installments (id, user_id) on delete set null (debt_installment_id),
  foreign key (refund_of_id, user_id) references public.transactions (id, user_id) on delete set null (refund_of_id),
  foreign key (credit_card_statement_id, user_id) references public.credit_card_statements (id, user_id) on delete set null (credit_card_statement_id)
);
-- Marking a recurring bill as paid twice is impossible.
create unique index transactions_recurring_occurrence_uq
  on public.transactions (recurring_id, occurrence_date) where recurring_id is not null;
create index transactions_user_date_idx on public.transactions (user_id, date desc);
create index transactions_account_idx on public.transactions (account_id);
create index transactions_to_account_idx on public.transactions (to_account_id) where to_account_id is not null;
create index transactions_category_idx on public.transactions (category_id) where category_id is not null;
create index transactions_debt_idx on public.transactions (debt_id) where debt_id is not null;

alter table public.debt_installments
  add foreign key (transaction_id, user_id) references public.transactions (id, user_id) on delete set null (transaction_id);

-- Currency consistency: a foreign-currency charge must carry its exchange rate.
create or replace function public.validate_transaction()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  acc_currency text;
begin
  select currency into acc_currency from public.accounts where id = new.account_id and user_id = new.user_id;
  if acc_currency is null then
    raise exception 'Account not found';
  end if;
  if new.currency <> acc_currency and new.fx_rate is null then
    raise exception 'Exchange rate required when transaction currency (%) differs from account currency (%)', new.currency, acc_currency;
  end if;
  if new.currency = acc_currency and new.account_amount_minor <> new.amount_minor then
    raise exception 'Account amount must equal amount when currencies match';
  end if;
  return new;
end;
$$;

create trigger transactions_validate
  before insert or update on public.transactions
  for each row execute function public.validate_transaction();

-- ---------------------------------------------------------------------------
-- budgets & savings
-- ---------------------------------------------------------------------------
create table public.budgets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  period text not null check (period in ('weekly', 'monthly', 'custom')),
  start_date date not null,
  end_date date,
  category_id uuid,
  amount_minor bigint not null check (amount_minor > 0),
  currency text not null default 'EUR' check (currency in ('EUR', 'USD', 'HNL')),
  rollover boolean not null default false,
  is_special boolean not null default false,
  is_template boolean not null default false,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  check (end_date is null or end_date >= start_date),
  foreign key (category_id, user_id) references public.categories (id, user_id) on delete cascade
);
create index budgets_user_idx on public.budgets (user_id);

create table public.savings_goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  kind text not null default 'other' check (kind in ('emergency', 'travel', 'university', 'semester_ticket', 'certification', 'christmas', 'purchase', 'other')),
  target_minor bigint not null check (target_minor > 0),
  currency text not null default 'EUR' check (currency in ('EUR', 'USD', 'HNL')),
  deadline date,
  account_id uuid,
  priority smallint not null default 3 check (priority between 1 and 5),
  status text not null default 'active' check (status in ('active', 'paused', 'completed', 'archived')),
  notes text check (char_length(notes) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  foreign key (account_id, user_id) references public.accounts (id, user_id) on delete set null (account_id)
);
create index savings_goals_user_idx on public.savings_goals (user_id);

-- Contributions are reservations of money, never expenses.
create table public.savings_contributions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  goal_id uuid not null,
  date date not null,
  amount_minor bigint not null check (amount_minor <> 0),
  transaction_id uuid,
  note text check (char_length(note) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (goal_id, user_id) references public.savings_goals (id, user_id) on delete cascade,
  foreign key (transaction_id, user_id) references public.transactions (id, user_id) on delete set null (transaction_id)
);
create index savings_contributions_goal_idx on public.savings_contributions (goal_id);
create index savings_contributions_user_idx on public.savings_contributions (user_id);

-- ---------------------------------------------------------------------------
-- scenarios & decisions
-- ---------------------------------------------------------------------------
create table public.financial_scenarios (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  description text check (char_length(description) <= 2000),
  params jsonb not null default '{}',
  result_summary jsonb,
  applied_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id)
);
create index financial_scenarios_user_idx on public.financial_scenarios (user_id);

create table public.financial_decisions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 160),
  decision_date date not null,
  description text check (char_length(description) <= 4000),
  estimated_cost_minor bigint,
  actual_cost_minor bigint,
  currency text not null default 'EUR' check (currency in ('EUR', 'USD', 'HNL')),
  expected_benefit text check (char_length(expected_benefit) <= 2000),
  alternatives text check (char_length(alternatives) <= 2000),
  reason text check (char_length(reason) <= 2000),
  financial_impact text check (char_length(financial_impact) <= 2000),
  scenario_id uuid,
  review_date date,
  final_outcome text check (char_length(final_outcome) <= 4000),
  status text not null default 'considering' check (status in ('considering', 'planned', 'approved', 'rejected', 'completed', 'under_review')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (scenario_id, user_id) references public.financial_scenarios (id, user_id) on delete set null (scenario_id)
);
create index financial_decisions_user_idx on public.financial_decisions (user_id);

-- ---------------------------------------------------------------------------
-- reminders & notifications
-- ---------------------------------------------------------------------------
create table public.reminders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  type text not null check (type in ('bill', 'credit_card', 'debt', 'subscription_renewal', 'subscription_reactivation',
    'budget_review', 'monthly_review', 'savings_deadline', 'tax_documents', 'tax_deadline', 'custom')),
  title text not null check (char_length(title) between 1 and 160),
  due_date date not null,
  lead_days smallint[] not null default '{3,1}',
  repeat text check (repeat in ('weekly', 'monthly', 'yearly')),
  related_table text check (char_length(related_table) <= 60),
  related_id uuid,
  is_active boolean not null default true,
  last_notified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id)
);
create index reminders_user_idx on public.reminders (user_id, due_date);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  reminder_id uuid,
  title text not null check (char_length(title) between 1 and 160),
  body text check (char_length(body) <= 1000),
  severity text not null default 'info' check (severity in ('info', 'warning', 'critical')),
  scheduled_for timestamptz,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (reminder_id, user_id) references public.reminders (id, user_id) on delete set null (reminder_id)
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);

-- ---------------------------------------------------------------------------
-- German tax centre
-- ---------------------------------------------------------------------------
create table public.tax_years (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  year smallint not null check (year between 2000 and 2100),
  status text not null default 'collecting' check (status in ('collecting', 'ready', 'filed', 'assessed')),
  filing_deadline date,
  -- Configurable thresholds: { "key": { "value_minor": 123, "year": 2025, "source": "..." } }
  parameters jsonb not null default '{}',
  assessed_refund_minor bigint,
  notes text check (char_length(notes) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  unique (user_id, year)
);

create table public.tax_documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  tax_year_id uuid not null,
  doc_type text not null check (doc_type in ('lohnsteuerbescheinigung', 'gehaltsabrechnung', 'enrollment_certificate',
    'tuition_confirmation', 'scholarship', 'health_insurance', 'receipt', 'tax_id_status', 'other')),
  title text not null check (char_length(title) between 1 and 160),
  status text not null default 'missing' check (status in ('missing', 'requested', 'received', 'not_applicable')),
  storage_path text,
  received_at date,
  notes text check (char_length(notes) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  foreign key (tax_year_id, user_id) references public.tax_years (id, user_id) on delete cascade
);
create index tax_documents_year_idx on public.tax_documents (tax_year_id);
create index tax_documents_user_idx on public.tax_documents (user_id);

create table public.tax_records (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  tax_year_id uuid not null,
  record_type text not null check (record_type in ('gross_income', 'net_income', 'lohnsteuer', 'kirchensteuer', 'solidaritaetszuschlag',
    'health_insurance', 'pension', 'tuition', 'scholarship', 'student_financing', 'equipment', 'software', 'books',
    'certification', 'work_expense', 'transport', 'other_deductible')),
  classification text not null check (classification in ('income', 'tax_withheld', 'social_contribution', 'sonderausgaben', 'werbungskosten', 'other')),
  employer text check (char_length(employer) <= 120),
  period_start date,
  period_end date,
  amount_minor bigint not null check (amount_minor >= 0),
  currency text not null default 'EUR' check (currency in ('EUR', 'USD', 'HNL')),
  description text check (char_length(description) <= 1000),
  transaction_id uuid,
  document_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (tax_year_id, user_id) references public.tax_years (id, user_id) on delete cascade,
  foreign key (transaction_id, user_id) references public.transactions (id, user_id) on delete set null (transaction_id),
  foreign key (document_id, user_id) references public.tax_documents (id, user_id) on delete set null (document_id)
);
create index tax_records_year_idx on public.tax_records (tax_year_id);
create index tax_records_user_idx on public.tax_records (user_id);

-- ---------------------------------------------------------------------------
-- exchange rates
-- ---------------------------------------------------------------------------
create table public.exchange_rates (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  base_currency text not null check (base_currency in ('EUR', 'USD', 'HNL')),
  quote_currency text not null check (quote_currency in ('EUR', 'USD', 'HNL')),
  rate numeric(20, 10) not null check (rate > 0),
  rate_date date not null,
  source text not null default 'manual' check (source in ('manual', 'ecb')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (base_currency <> quote_currency),
  unique (user_id, base_currency, quote_currency, rate_date)
);
create index exchange_rates_user_idx on public.exchange_rates (user_id);

-- ---------------------------------------------------------------------------
-- audit log (written only by triggers)
-- ---------------------------------------------------------------------------
create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  table_name text not null,
  record_id uuid not null,
  action text not null check (action in ('insert', 'update', 'delete')),
  old_data jsonb,
  new_data jsonb,
  created_at timestamptz not null default now()
);
create index audit_logs_user_idx on public.audit_logs (user_id, created_at desc);
create index audit_logs_record_idx on public.audit_logs (record_id);

create or replace function public.write_audit_log()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    -- Skip while the owning auth user is being deleted (account deletion cascade).
    if not exists (select 1 from auth.users where id = old.user_id) then
      return old;
    end if;
    insert into public.audit_logs (user_id, table_name, record_id, action, old_data)
    values (old.user_id, tg_table_name, old.id, 'delete', to_jsonb(old));
    return old;
  elsif tg_op = 'UPDATE' then
    insert into public.audit_logs (user_id, table_name, record_id, action, old_data, new_data)
    values (new.user_id, tg_table_name, new.id, 'update', to_jsonb(old), to_jsonb(new));
    return new;
  else
    insert into public.audit_logs (user_id, table_name, record_id, action, new_data)
    values (new.user_id, tg_table_name, new.id, 'insert', to_jsonb(new));
    return new;
  end if;
end;
$$;

do $$
declare
  t text;
begin
  foreach t in array array['accounts', 'transactions', 'credit_cards', 'credit_card_statements', 'debts', 'debt_installments']
  loop
    execute format(
      'create trigger %I after insert or update or delete on public.%I for each row execute function public.write_audit_log()',
      t || '_audit', t);
  end loop;
end;
$$;

-- updated_at triggers
do $$
declare
  t text;
begin
  foreach t in array array['profiles', 'user_settings', 'accounts', 'credit_cards', 'credit_card_statements', 'categories',
    'recurring_transactions', 'subscriptions', 'debts', 'debt_installments', 'transactions', 'budgets', 'savings_goals',
    'savings_contributions', 'financial_scenarios', 'financial_decisions', 'reminders', 'notifications', 'tax_years',
    'tax_documents', 'tax_records', 'exchange_rates']
  loop
    execute format(
      'create trigger %I before update on public.%I for each row execute function public.set_updated_at()',
      t || '_updated_at', t);
  end loop;
end;
$$;
