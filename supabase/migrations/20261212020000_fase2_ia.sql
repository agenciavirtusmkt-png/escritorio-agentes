-- IA dos agentes: marca aprovações já tratadas e deixa o dono cadastrar leads
alter table public.approvals add column processed_at timestamptz;
create index approvals_unprocessed_idx on public.approvals (resolved_at) where status <> 'pending' and processed_at is null;

create policy "dono cria leads" on public.leads for insert to authenticated
  with check ((select private.is_owner()) and stage = 'prospected');
grant insert (business, niche, city, phone, instagram, website, notes) on public.leads to authenticated;
