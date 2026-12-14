-- Central Kohari Family — tabelas de clientes (pipeline) e notas fiscais.
-- Os nomes das colunas seguem exatamente os campos usados no app (src/types.ts),
-- por isso estão entre aspas (camelCase).
-- Como usar: Supabase → SQL Editor → cole e rode. Pode rodar de novo sem problema.

create table if not exists public.clients (
  "id"           text primary key,
  "clientName"   text not null,
  "company"      text,
  "projectTitle" text not null,
  "value"        numeric not null default 0,
  "status"       text not null default 'em_andamento',
  "deadline"     text,
  "contact"      text,
  "notes"        text,
  "createdAt"    text default (now()::text)
);

create table if not exists public.invoices (
  "id"          text primary key,
  "number"      text not null,
  "clientName"  text not null,
  "cnpjCpf"     text,
  "description" text not null,
  "value"       numeric not null default 0,
  "taxRate"     numeric,
  "netValue"    numeric,
  "issueDate"   text not null,
  "dueDate"     text,
  "paymentDate" text,
  "status"      text not null default 'emitida',
  "notes"       text,
  "sheetLink"   text,
  "createdAt"   text default (now()::text)
);

-- Mesma proteção das outras tabelas: só usuários logados.
do $$
declare
  t text;
begin
  foreach t in array array['clients', 'invoices'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "authenticated_full_access" on public.%I', t);
    execute format('create policy "authenticated_full_access" on public.%I for all to authenticated using (true) with check (true)', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

-- Conferência
select c.relname as tabela, c.relrowsecurity as rls_ativo,
  (select string_agg(p.policyname || ' ' || p.roles::text, '; ')
     from pg_policies p where p.schemaname = 'public' and p.tablename = c.relname) as politicas
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relname in ('tasks', 'events', 'finance', 'clients', 'invoices')
order by 1;
