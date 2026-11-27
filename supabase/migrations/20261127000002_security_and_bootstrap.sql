-- Row Level Security, new-user bootstrap, private storage, and self-service account deletion.

-- ---------------------------------------------------------------------------
-- Row Level Security: every user-owned table, owner-only access.
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
create policy "profiles_select_own" on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy "profiles_update_own" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

alter table public.user_settings enable row level security;
create policy "settings_select_own" on public.user_settings for select to authenticated using (user_id = (select auth.uid()));
create policy "settings_update_own" on public.user_settings for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

do $$
declare
  t text;
begin
  foreach t in array array['accounts', 'credit_cards', 'credit_card_statements', 'categories', 'recurring_transactions',
    'subscriptions', 'debts', 'debt_installments', 'transactions', 'budgets', 'savings_goals', 'savings_contributions',
    'financial_scenarios', 'financial_decisions', 'reminders', 'notifications', 'tax_years', 'tax_documents',
    'tax_records', 'exchange_rates']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for select to authenticated using (user_id = (select auth.uid()))', t || '_select_own', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (user_id = (select auth.uid()))', t || '_insert_own', t);
    execute format('create policy %I on public.%I for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t || '_update_own', t);
    execute format('create policy %I on public.%I for delete to authenticated using (user_id = (select auth.uid()))', t || '_delete_own', t);
  end loop;
end;
$$;

-- Audit logs: readable by the owner, never writable from the client.
alter table public.audit_logs enable row level security;
create policy "audit_logs_select_own" on public.audit_logs for select to authenticated using (user_id = (select auth.uid()));

-- Defence in depth: the anonymous role gets nothing in this schema.
revoke all on all tables in schema public from anon;
revoke all on all functions in schema public from anon;
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on functions from anon;

-- ---------------------------------------------------------------------------
-- New user bootstrap: profile, settings, generic default categories.
-- (No personal financial data is seeded.)
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id) values (new.id);
  insert into public.user_settings (user_id) values (new.id);

  insert into public.categories (user_id, kind, system_key, name, color, is_essential)
  values
    (new.id, 'income', 'salary', 'Salary', '#2f7d62', false),
    (new.id, 'income', 'family_support', 'Family support', '#3d8a8a', false),
    (new.id, 'income', 'refund_income', 'Refunds & reimbursements', '#5a8f5a', false),
    (new.id, 'income', 'other_income', 'Other income', '#6b7f75', false),
    (new.id, 'expense', 'rent', 'Rent', '#8a5a44', true),
    (new.id, 'expense', 'insurance', 'Insurance', '#4f6475', true),
    (new.id, 'expense', 'phone_internet', 'Phone & internet', '#4a6a8a', true),
    (new.id, 'expense', 'subscriptions', 'Subscriptions', '#5f7470', false),
    (new.id, 'expense', 'groceries', 'Groceries', '#5a8a4a', true),
    (new.id, 'expense', 'hygiene', 'Hygiene & personal care', '#8a7a4a', true),
    (new.id, 'expense', 'transport', 'Transport', '#4a7a8a', true),
    (new.id, 'expense', 'education', 'Education', '#3a6a9a', true),
    (new.id, 'expense', 'entertainment', 'Entertainment', '#9a5a4f', false),
    (new.id, 'expense', 'dining', 'Eating out', '#a0663c', false),
    (new.id, 'expense', 'shopping', 'Shopping', '#9a6a4a', false),
    (new.id, 'expense', 'health', 'Health', '#4a8a7a', true),
    (new.id, 'expense', 'holidays', 'Holidays & gifts', '#a04a4a', false),
    (new.id, 'expense', 'fees_interest', 'Fees & interest', '#7a7a7a', false),
    (new.id, 'expense', 'other_expense', 'Other', '#8a8a80', false);
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Private storage for receipts and tax documents. Files live under <user_id>/...
-- Access from the app is via short-lived signed URLs only.
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('documents', 'documents', false, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'application/pdf'])
on conflict (id) do nothing;

create policy "documents_select_own" on storage.objects for select to authenticated
  using (bucket_id = 'documents' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "documents_insert_own" on storage.objects for insert to authenticated
  with check (bucket_id = 'documents' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "documents_update_own" on storage.objects for update to authenticated
  using (bucket_id = 'documents' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "documents_delete_own" on storage.objects for delete to authenticated
  using (bucket_id = 'documents' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- ---------------------------------------------------------------------------
-- Self-service account deletion. The app deletes stored files first, then calls this.
-- Deleting the auth user cascades to every user-owned row.
-- ---------------------------------------------------------------------------
create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'Not authenticated';
  end if;
  delete from auth.users where id = uid;
end;
$$;

revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
