-- Fábrica de Sites: oferta, expediente, rotinas, manuais de cada agente, frentes de prospecção e conversa da equipe

-- 1. Configurações da agência e da rotina
alter table public.settings
  add column if not exists addon text not null default '',
  add column if not exists routines_enabled boolean not null default true,
  add column if not exists work_start int not null default 8 check (work_start between 0 and 23),
  add column if not exists work_end int not null default 18 check (work_end between 1 and 24),
  add column if not exists work_days int[] not null default '{1,2,3,4,5}',   -- 0 = domingo
  add column if not exists daily_outreach int not null default 15 check (daily_outreach between 0 and 100),
  add column if not exists prospect_per_hour int not null default 5 check (prospect_per_hour between 0 and 20);

update public.settings set
  agency_name = 'Fábrica de Sites',
  offer = 'Landing page profissional para pequenos negócios',
  price = 'R$ 349',
  delivery_days = 2,
  addon = 'Domínio + hospedagem por 1 ano: R$ 150 (opcional)',
  daily_send_limit = greatest(daily_send_limit, 25)
where id = 1;

-- 2. Manuais (o "cérebro" que cada agente consulta). agent_id nulo = vale para todos.
create table if not exists public.knowledge (
  id bigint generated always as identity primary key,
  agent_id text references public.agents (id),
  title text not null,
  body text not null,
  sort int not null default 0,
  updated_at timestamptz not null default now()
);
alter table public.knowledge enable row level security;
revoke all on public.knowledge from anon;
grant select, insert, update, delete on public.knowledge to authenticated;
create policy "dono lê manuais" on public.knowledge for select to authenticated using ((select private.is_owner()));
create policy "dono escreve manuais" on public.knowledge for all to authenticated using ((select private.is_owner())) with check ((select private.is_owner()));
create trigger knowledge_touch before update on public.knowledge for each row execute function private.touch_updated_at();

-- 3. Frentes de prospecção (nicho + lugar) que o Rafa vai rodando
create table if not exists public.targets (
  id bigint generated always as identity primary key,
  niche text not null,
  city text not null,
  active boolean not null default true,
  last_used_at timestamptz,
  found int not null default 0,
  added_by text not null default 'voce',
  created_at timestamptz not null default now(),
  unique (niche, city)
);
alter table public.targets enable row level security;
revoke all on public.targets from anon;
grant select, insert, update, delete on public.targets to authenticated;
create policy "dono lê frentes" on public.targets for select to authenticated using ((select private.is_owner()));
create policy "dono altera frentes" on public.targets for all to authenticated using ((select private.is_owner())) with check ((select private.is_owner()));

insert into public.targets (niche, city) values
  ('clínica odontológica', 'Fortaleza, CE'), ('salão de beleza', 'Fortaleza, CE'), ('barbearia', 'Fortaleza, CE'),
  ('clínica de estética', 'Fortaleza, CE'), ('pet shop', 'Fortaleza, CE'), ('oficina mecânica', 'Fortaleza, CE'),
  ('personal trainer', 'Fortaleza, CE'), ('nutricionista', 'Fortaleza, CE'), ('fisioterapia', 'Fortaleza, CE'),
  ('escritório de contabilidade', 'Fortaleza, CE'), ('advogado', 'Fortaleza, CE'), ('assistência técnica de celular', 'Fortaleza, CE'),
  ('lava jato', 'Fortaleza, CE'), ('psicólogo', 'Fortaleza, CE'), ('dedetizadora', 'Fortaleza, CE')
on conflict do nothing;

-- 4. Conversa da equipe (os agentes conversando entre si)
create table if not exists public.team_chat (
  id bigint generated always as identity primary key,
  speaker text not null references public.agents (id),
  text text not null,
  topic text,
  created_at timestamptz not null default now()
);
alter table public.team_chat enable row level security;
revoke all on public.team_chat from anon;
grant select on public.team_chat to authenticated;
create policy "dono lê conversa da equipe" on public.team_chat for select to authenticated using ((select private.is_owner()));
alter publication supabase_realtime add table public.team_chat;

-- 5. Controle das rotinas e dos follow-ups
create table if not exists public.routine_state (
  key text primary key,
  last_at timestamptz not null default now()
);
alter table public.routine_state enable row level security;
revoke all on public.routine_state from anon, authenticated;

alter table public.leads
  add column if not exists contacted_at timestamptz,
  add column if not exists followups int not null default 0;

grant update (addon, routines_enabled, work_start, work_end, work_days, daily_outreach, prospect_per_hour) on public.settings to authenticated;

-- 6. Aviso para o dono responder pessoalmente (ex.: lead perguntou se fala com um robô)
alter table public.approvals drop constraint approvals_kind_check;
alter table public.approvals add constraint approvals_kind_check check (kind in ('message', 'price', 'decision', 'site', 'alert'));
