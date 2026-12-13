-- Per-user tenant isolation for uploaded batches, audit rows, and suppliers.
-- Prevents upload history, supplier rows, dedupe collisions, and clear actions
-- from leaking or affecting data across different authenticated users.

-- 1. Normalize existing import_batches.uploaded_by and index per-user lookups.
update public.import_batches
set uploaded_by = lower(trim(uploaded_by))
where uploaded_by <> lower(trim(uploaded_by));

create index if not exists idx_import_batches_uploaded_by_created_at
  on public.import_batches (uploaded_by, created_at desc, id desc);

-- 2. Add uploaded_by to suppliers and backfill from parent import_batches.
alter table public.suppliers
  add column if not exists uploaded_by text;

update public.suppliers s
set uploaded_by = lower(trim(b.uploaded_by))
from public.import_batches b
where s.batch_id = b.id
  and (s.uploaded_by is null or s.uploaded_by <> lower(trim(b.uploaded_by)));

alter table public.suppliers
  alter column uploaded_by set not null;

-- 3. Scope supplier deduplication per user instead of globally across users.
alter table public.suppliers
  drop constraint if exists suppliers_dedupe_key_key;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'suppliers_uploaded_by_dedupe_key_key'
      and conrelid = 'public.suppliers'::regclass
  ) then
    alter table public.suppliers
      add constraint suppliers_uploaded_by_dedupe_key_key
      unique (uploaded_by, dedupe_key);
  end if;
end
$$;

create index if not exists idx_suppliers_uploaded_by_created_at
  on public.suppliers (uploaded_by, created_at desc, id desc);

-- 4. Enforce non-empty uploaded_by inside atomic commit_import RPC.
create or replace function public.commit_import(p_batch jsonb, p_rows jsonb)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_batch_id uuid;
  v_uploaded_by text;
  v_row jsonb;
  v_status text;
  v_reasons text[];
  v_notes text[];
  v_count integer;
begin
  v_uploaded_by := lower(trim(coalesce(p_batch->>'uploaded_by', '')));
  if v_uploaded_by = '' then
    raise exception 'uploaded_by is required';
  end if;

  insert into public.import_batches
    (file_name, file_sha256, uploaded_by, upload_date_ist, mapping_source, model)
  values
    (
      p_batch->>'file_name',
      p_batch->>'file_sha256',
      v_uploaded_by,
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
          'uploaded_by', v_uploaded_by,
          'created_at', now()
        )
      )
      on conflict (uploaded_by, dedupe_key) do nothing;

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
