-- Central Kohari Family — alinha as tabelas antigas com os campos que o app salva (src/types.ts).
-- Não apaga dados: só adiciona colunas e troca date/time por text
-- (o app usa valores como 'Dia todo' e datas DD/MM/AAAA, que os tipos date/time recusam).

alter table public.tasks   alter column due  type text using due::text;

alter table public.events  alter column date type text using date::text;
alter table public.events  alter column time type text using time::text;
alter table public.events  add column if not exists gcal_id text;
alter table public.events  add column if not exists description text;

alter table public.finance alter column date type text using date::text;
alter table public.finance add column if not exists is_recurring boolean;
alter table public.finance add column if not exists recurrence_type text;
alter table public.finance add column if not exists recurrence_months integer;
alter table public.finance add column if not exists installment_current integer;
alter table public.finance add column if not exists installment_total integer;
alter table public.finance add column if not exists recurrence_group_id text;
alter table public.finance add column if not exists is_course boolean;
alter table public.finance add column if not exists course_platform text;
alter table public.finance add column if not exists course_status text;
alter table public.finance add column if not exists course_link text;
alter table public.finance add column if not exists course_area text;

-- Faz a API do Supabase enxergar as colunas novas imediatamente
notify pgrst, 'reload schema';

select table_name, string_agg(column_name || ':' || data_type, ', ' order by ordinal_position) as colunas
from information_schema.columns
where table_schema = 'public' and table_name in ('tasks', 'events', 'finance', 'clients', 'invoices')
group by table_name order by 1;
