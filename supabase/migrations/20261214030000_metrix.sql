-- Sincronia com o Metrix CRM: em que etapa cada lead já está lá (tabela à parte para não mexer no lead)
create table if not exists public.metrix_sync (
  lead_id bigint primary key references public.leads(id) on delete cascade,
  stage text not null,
  card_id text,
  synced_at timestamptz not null default now()
);
alter table public.metrix_sync enable row level security;
revoke all on public.metrix_sync from anon;
create policy "dono lê sincronia" on public.metrix_sync for select to authenticated using ((select private.is_owner()));
