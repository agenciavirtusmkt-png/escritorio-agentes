-- Fase 3: Léo, Carla e Duda + configurações da agência + você move os leads no funil

-- Configurações da agência (uma linha só)
create table public.settings (
  id int primary key default 1 check (id = 1),
  agency_name text not null default 'Agência Virtus',
  offer text not null default 'Landing page profissional',
  price text not null default '',
  delivery_days int not null default 5,
  updated_at timestamptz not null default now()
);
insert into public.settings (id) values (1);
alter table public.settings enable row level security;
create policy "dono lê configurações" on public.settings for select to authenticated using ((select private.is_owner()));
create policy "dono altera configurações" on public.settings for update to authenticated
  using ((select private.is_owner())) with check ((select private.is_owner()));
grant select on public.settings to authenticated;
grant update (agency_name, offer, price, delivery_days) on public.settings to authenticated;

-- Novos campos dos leads
alter table public.leads add column last_reply text;
alter table public.leads add column meeting_at timestamptz;
alter table public.leads add column proposal text;
alter table public.leads add column site_draft text;

-- Você move o lead de etapa pela tela (as respostas chegam no seu WhatsApp)
create policy "dono atualiza leads" on public.leads for update to authenticated
  using ((select private.is_owner()))
  with check ((select private.is_owner()) and stage in ('contacted', 'replied', 'meeting', 'proposal', 'sold', 'lost', 'delivered', 'discarded'));
grant update (stage, last_reply, meeting_at, phone, notes) on public.leads to authenticated;

-- Aprovação do site pronto
alter table public.approvals drop constraint approvals_kind_check;
alter table public.approvals add constraint approvals_kind_check check (kind in ('message', 'price', 'decision', 'site'));

alter publication supabase_realtime add table public.settings;
