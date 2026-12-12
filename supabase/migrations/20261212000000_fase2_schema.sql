-- Fase 2: banco do Escritório de Agentes
-- Quem escreve os dados dos agentes são as funções do servidor (service role, que ignora RLS).
-- No navegador, só o dono do escritório (tabela private.owners) lê e responde.

create schema if not exists private;

-- Dono(s) do escritório: ids de usuários do Supabase Auth
create table private.owners (
  user_id uuid primary key references auth.users (id) on delete cascade
);

create or replace function private.is_owner()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from private.owners o where o.user_id = (select auth.uid()));
$$;
revoke all on function private.is_owner() from public;
grant usage on schema private to authenticated;
grant execute on function private.is_owner() to authenticated;

create or replace function private.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- Agentes (um por personagem)
create table public.agents (
  id text primary key,
  name text not null,
  role text not null,
  status text not null default 'idle' check (status in ('working', 'waiting', 'idle', 'meeting')),
  now text not null default '',
  room text not null default 'lounge',
  model text,
  tokens bigint not null default 0,
  calls integer not null default 0,
  cost_usd numeric(12, 6) not null default 0,
  updated_at timestamptz not null default now()
);
create trigger agents_touch before update on public.agents for each row execute function private.touch_updated_at();

-- Leads (empresas prospectadas) e em que etapa do funil estão
create table public.leads (
  id bigint generated always as identity primary key,
  business text not null,
  niche text,
  city text,
  phone text,
  instagram text,
  website text,
  stage text not null default 'prospected' check (stage in ('prospected', 'qualified', 'discarded', 'contacted', 'replied', 'meeting', 'proposal', 'sold', 'lost', 'delivered')),
  owner_agent text references public.agents (id),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index leads_stage_idx on public.leads (stage);
create index leads_owner_agent_idx on public.leads (owner_agent);
create trigger leads_touch before update on public.leads for each row execute function private.touch_updated_at();

-- Fila de tarefas de cada agente
create table public.tasks (
  id bigint generated always as identity primary key,
  agent_id text not null references public.agents (id),
  kind text not null check (kind in ('prospect', 'outreach', 'schedule', 'proposal', 'site', 'instruction')),
  lead_id bigint references public.leads (id) on delete set null,
  status text not null default 'queued' check (status in ('queued', 'running', 'done', 'failed')),
  input jsonb not null default '{}'::jsonb,
  output jsonb,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz
);
create index tasks_agent_status_idx on public.tasks (agent_id, status, created_at);
create index tasks_lead_idx on public.tasks (lead_id);

-- Linha do tempo: tudo que acontece no escritório
create table public.events (
  id bigint generated always as identity primary key,
  agent_id text references public.agents (id), -- nulo = você
  kind text not null check (kind in ('work', 'handoff', 'approval', 'done', 'idle', 'you', 'meeting', 'error')),
  text text not null,
  lead_id bigint references public.leads (id) on delete set null,
  created_at timestamptz not null default now()
);
create index events_created_idx on public.events (created_at desc);
create index events_agent_idx on public.events (agent_id, created_at desc);
create index events_lead_idx on public.events (lead_id);

-- Pedidos de aprovação para você
create table public.approvals (
  id bigint generated always as identity primary key,
  agent_id text not null references public.agents (id),
  kind text not null check (kind in ('message', 'price', 'decision')),
  title text not null,
  body text not null,
  lead_id bigint references public.leads (id) on delete set null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'change_requested')),
  response text,
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);
create index approvals_pending_idx on public.approvals (created_at) where status = 'pending';
create index approvals_agent_idx on public.approvals (agent_id);
create index approvals_lead_idx on public.approvals (lead_id);

-- Chat entre você e cada agente
create table public.messages (
  id bigint generated always as identity primary key,
  agent_id text not null references public.agents (id),
  sender text not null check (sender in ('voce', 'agent')),
  text text not null,
  created_at timestamptz not null default now()
);
create index messages_agent_idx on public.messages (agent_id, created_at);

-- Reuniões e falas
create table public.meetings (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('daily', 'weekly', 'livre')),
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  summary text
);
create table public.meeting_lines (
  id bigint generated always as identity primary key,
  meeting_id bigint not null references public.meetings (id) on delete cascade,
  speaker text not null, -- id do agente ou 'voce'
  text text not null,
  created_at timestamptz not null default now()
);
create index meeting_lines_meeting_idx on public.meeting_lines (meeting_id, created_at);

-- Segurança: RLS em tudo; o dono lê tudo e responde aprovações e chat
alter table public.agents enable row level security;
alter table public.leads enable row level security;
alter table public.tasks enable row level security;
alter table public.events enable row level security;
alter table public.approvals enable row level security;
alter table public.messages enable row level security;
alter table public.meetings enable row level security;
alter table public.meeting_lines enable row level security;

create policy "dono lê agentes" on public.agents for select to authenticated using ((select private.is_owner()));
create policy "dono lê leads" on public.leads for select to authenticated using ((select private.is_owner()));
create policy "dono lê tarefas" on public.tasks for select to authenticated using ((select private.is_owner()));
create policy "dono cria tarefas" on public.tasks for insert to authenticated with check ((select private.is_owner()) and kind = 'instruction');
create policy "dono lê eventos" on public.events for select to authenticated using ((select private.is_owner()));
create policy "dono lê aprovações" on public.approvals for select to authenticated using ((select private.is_owner()));
create policy "dono responde aprovações" on public.approvals for update to authenticated
  using ((select private.is_owner()) and status = 'pending')
  with check ((select private.is_owner()));
create policy "dono lê mensagens" on public.messages for select to authenticated using ((select private.is_owner()));
create policy "dono escreve mensagens" on public.messages for insert to authenticated with check ((select private.is_owner()) and sender = 'voce');
create policy "dono lê reuniões" on public.meetings for select to authenticated using ((select private.is_owner()));
create policy "dono lê falas" on public.meeting_lines for select to authenticated using ((select private.is_owner()));
create policy "dono fala na reunião" on public.meeting_lines for insert to authenticated with check ((select private.is_owner()) and speaker = 'voce');

-- Ninguém sem login acessa nada
revoke all on all tables in schema public from anon;
grant select on all tables in schema public to authenticated;
grant insert on public.tasks, public.messages, public.meeting_lines to authenticated;
grant update (status, response, resolved_at) on public.approvals to authenticated;

-- Tempo real para a tela
alter publication supabase_realtime add table public.agents, public.events, public.approvals, public.messages, public.leads, public.meeting_lines;

-- Equipe inicial
insert into public.agents (id, name, role, room) values
  ('sofia', 'Sofia', 'Gerência', 'reuniao'),
  ('rafa', 'Rafa', 'Prospecção', 'prospeccao'),
  ('bia', 'Bia', 'Comercial', 'comercial'),
  ('leo', 'Léo', 'Agenda', 'agenda'),
  ('carla', 'Carla', 'Fechamento', 'fechamento'),
  ('duda', 'Duda', 'Estúdio de sites', 'estudio');
