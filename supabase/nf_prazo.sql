-- Entradas de trabalho: nota fiscal e prazo de pagamento (30/45/60 dias)
alter table public.finance add column if not exists has_nf boolean;
alter table public.finance add column if not exists payment_term integer;
notify pgrst, 'reload schema';
