-- Central Kohari Family — forma de pagamento nas despesas (Pix / cartão de crédito).
-- Como usar: Supabase → SQL Editor → cole e rode. Pode rodar de novo sem problema.
alter table public.finance add column if not exists payment_method text;
alter table public.finance add column if not exists card_bill_value numeric;
notify pgrst, 'reload schema';
