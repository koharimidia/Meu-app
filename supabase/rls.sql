-- Central Kohari Family — proteção das tabelas (Row Level Security)
--
-- Como usar: Supabase → SQL Editor → cole este arquivo inteiro → Run.
--
-- Efeito: só usuários LOGADOS (sessão válida do Supabase Auth) podem ler e
-- gravar. Quem tiver apenas a chave pública (que aparece no site) não acessa nada.
--
-- IMPORTANTE: como qualquer conta logada vê todos os dados, desative o cadastro
-- público: Authentication → Sign In / Providers → desligue "Allow new users to sign up".
-- Crie as contas da família em Authentication → Users → "Add user".

do $$
declare
  t text;
begin
  foreach t in array array['tasks', 'events', 'finance', 'clients', 'invoices'] loop
    if to_regclass('public.' || t) is null then
      raise notice 'Tabela public.% não existe, pulando.', t;
      continue;
    end if;

    execute format('alter table public.%I enable row level security', t);

    -- Remove políticas antigas que possam liberar acesso anônimo
    execute format('drop policy if exists "authenticated_full_access" on public.%I', t);

    execute format(
      'create policy "authenticated_full_access" on public.%I
         for all to authenticated
         using (true) with check (true)', t);

    -- Garante que o papel anônimo não tenha permissão direta
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

-- Confira o resultado (rls_ativo deve ser true em todas):
select c.relname as tabela, c.relrowsecurity as rls_ativo
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname in ('tasks', 'events', 'finance', 'clients', 'invoices');

-- Políticas existentes (se aparecer alguma além de "authenticated_full_access"
-- com roles {anon} ou {public}, ela ainda libera acesso — apague-a):
select tablename, policyname, roles, cmd
from pg_policies
where schemaname = 'public'
  and tablename in ('tasks', 'events', 'finance', 'clients', 'invoices');
