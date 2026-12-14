-- Prospecção automática (Google Maps) e WhatsApp (uazapi)

-- Dados que vêm do Google Maps
alter table public.leads add column place_id text unique;
alter table public.leads add column address text;
alter table public.leads add column maps_url text;
alter table public.leads add column rating numeric(2, 1);
alter table public.leads add column reviews int;

-- Configurações do WhatsApp
alter table public.settings add column whatsapp_enabled boolean not null default false;
alter table public.settings add column daily_send_limit int not null default 15 check (daily_send_limit between 1 and 200);
grant update (whatsapp_enabled, daily_send_limit) on public.settings to authenticated;

-- Envio das aprovações pelo WhatsApp
alter table public.approvals add column sent_at timestamptz;
alter table public.approvals add column send_error text;

-- Conversa de WhatsApp de cada lead
create table public.wa_messages (
  id bigint generated always as identity primary key,
  lead_id bigint references public.leads (id) on delete cascade,
  direction text not null check (direction in ('in', 'out')),
  text text not null,
  wa_id text,
  created_at timestamptz not null default now()
);
create index wa_messages_lead_idx on public.wa_messages (lead_id, created_at);
create index wa_messages_out_day_idx on public.wa_messages (created_at) where direction = 'out';
alter table public.wa_messages enable row level security;
create policy "dono lê conversas" on public.wa_messages for select to authenticated using ((select private.is_owner()));
grant select on public.wa_messages to authenticated;

-- Você pode pedir buscas ao Rafa (tarefa de prospecção)
drop policy "dono cria tarefas" on public.tasks;
create policy "dono cria tarefas" on public.tasks for insert to authenticated
  with check ((select private.is_owner()) and kind in ('instruction', 'prospect'));

alter publication supabase_realtime add table public.wa_messages;
