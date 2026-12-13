-- Phase 2 initial schema for OneCliq Supplier Bulk Import.
-- Authority: docs/assignment/V04-target-template.xlsx + docs/spec.md §11.2.

create table if not exists public.import_batches (
  id uuid primary key default gen_random_uuid(),
  file_name text not null,
  file_sha256 text not null,
  uploaded_by text not null,
  upload_date_ist date not null,
  mapping_source text not null check (mapping_source in ('llm', 'cache', 'fallback')),
  model text,
  created_at timestamptz not null default now()
);

create table if not exists public.suppliers (
  id uuid primary key default gen_random_uuid(),
  dedupe_key text not null unique,
  batch_id uuid not null references public.import_batches(id),
  created_at timestamptz not null default now(),
  -- Template columns matching src/config/template.ts (V04)
  supplier_name text not null,
  state text not null,
  gstin text not null,
  pan text,
  contact_mobile text,
  email text,
  credit_days integer check (credit_days is null or (credit_days >= 0 and credit_days <= 180)),
  registered_on date
);

create table if not exists public.import_row_results (
  id bigint generated always as identity primary key,
  batch_id uuid not null references public.import_batches(id) on delete cascade,
  sheet_name text not null,
  row_number integer not null,
  status text not null check (status in ('imported', 'not_imported', 'skipped')),
  reasons text[] not null default '{}',
  notes text[] not null default '{}',
  source jsonb not null,
  unique (batch_id, sheet_name, row_number)
);

create table if not exists public.llm_mapping_cache (
  signature text primary key,
  mapping jsonb not null,
  model text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_suppliers_created_at
  on public.suppliers (created_at desc, id desc);

create index if not exists idx_import_row_results_batch_id
  on public.import_row_results (batch_id, id);

alter table public.import_batches enable row level security;
alter table public.suppliers enable row level security;
alter table public.import_row_results enable row level security;
alter table public.llm_mapping_cache enable row level security;
-- No policies on purpose: publishable-key clients can read and write nothing.

revoke all on public.import_batches, public.suppliers,
  public.import_row_results, public.llm_mapping_cache from anon, authenticated;
grant select, insert, update, delete on public.import_batches, public.suppliers,
  public.import_row_results, public.llm_mapping_cache to service_role;

create or replace function public.commit_import(p_batch jsonb, p_rows jsonb)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_batch_id uuid;
  v_row jsonb;
  v_status text;
  v_reasons text[];
  v_notes text[];
  v_count integer;
begin
  insert into public.import_batches
    (file_name, file_sha256, uploaded_by, upload_date_ist, mapping_source, model)
  values
    (
      p_batch->>'file_name',
      p_batch->>'file_sha256',
      p_batch->>'uploaded_by',
      (p_batch->>'upload_date_ist')::date,
      p_batch->>'mapping_source',
      p_batch->>'model'
    )
  returning id into v_batch_id;

  for v_row in select value from jsonb_array_elements(p_rows) loop
    v_status := v_row->>'status';
    v_reasons := array(
      select jsonb_array_elements_text(coalesce(v_row->'reasons', '[]'::jsonb))
    );
    v_notes := array(
      select jsonb_array_elements_text(coalesce(v_row->'notes', '[]'::jsonb))
    );

    if v_status = 'imported' then
      insert into public.suppliers
      select * from jsonb_populate_record(
        null::public.suppliers,
        (v_row->'record') || jsonb_build_object(
          'id', gen_random_uuid(),
          'dedupe_key', v_row->>'dedupe_key',
          'batch_id', v_batch_id,
          'created_at', now()
        )
      )
      on conflict (dedupe_key) do nothing;

      get diagnostics v_count = row_count;
      if v_count = 0 then
        v_status := 'skipped';
        v_reasons := array['Already imported: this supplier is already in the table'];
      end if;
    end if;

    insert into public.import_row_results
      (batch_id, sheet_name, row_number, status, reasons, notes, source)
    values
      (
        v_batch_id,
        v_row->>'sheet_name',
        (v_row->>'row_number')::integer,
        v_status,
        v_reasons,
        v_notes,
        v_row->'source'
      );
  end loop;

  return v_batch_id;
end;
$$;

revoke all on function public.commit_import(jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.commit_import(jsonb, jsonb) to service_role;
