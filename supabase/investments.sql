-- Central Kohari Family — aba Investimentos: metas e aportes.
-- Como usar: Supabase → SQL Editor → cole e rode. Pode rodar de novo sem problema.

create table if not exists public.invest_goals (
  "id"        text primary key,
  "name"      text not null,
  "goal"      numeric not null default 0,
  "position"  integer not null default 0,
  "createdAt" text default (now()::text)
);

create table if not exists public.invest_entries (
  "id"        text primary key,
  "goalId"    text not null references public.invest_goals("id") on delete cascade,
  "value"     numeric not null default 0,
  "date"      text not null,
  "note"      text,
  "createdAt" text default (now()::text)
);

create index if not exists invest_entries_goal_idx on public.invest_entries ("goalId");

-- As quatro metas iniciais (meta começa em zero).
insert into public.invest_goals ("id", "name", "position") values
  ('goal-reserva', 'Investimento da família', 1),
  ('goal-viagem', 'Viagem', 2),
  ('goal-equipamentos', 'Investimento em equipamentos', 3),
  ('goal-pessoal', 'Investimentos pessoais', 4)
on conflict ("id") do nothing;

-- Mesma proteção das outras tabelas: só usuários logados.
do $$
declare
  t text;
begin
  foreach t in array array['invest_goals', 'invest_entries'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "authenticated_full_access" on public.%I', t);
    execute format('create policy "authenticated_full_access" on public.%I for all to authenticated using (true) with check (true)', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

notify pgrst, 'reload schema';

select "id", "name", "goal" from public.invest_goals order by "position";
