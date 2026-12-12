-- O dono pode abrir e encerrar reuniões pela tela
create policy "dono cria reuniões" on public.meetings for insert to authenticated with check ((select private.is_owner()));
create policy "dono encerra reuniões" on public.meetings for update to authenticated
  using ((select private.is_owner()))
  with check ((select private.is_owner()));
grant insert on public.meetings to authenticated;
grant update (ended_at, summary) on public.meetings to authenticated;
alter publication supabase_realtime add table public.meetings;
