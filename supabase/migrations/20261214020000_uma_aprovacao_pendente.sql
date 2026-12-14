-- Evita rascunhos repetidos quando duas rodadas dos agentes rodam ao mesmo tempo
delete from approvals a using approvals b
 where a.status = 'pending' and b.status = 'pending' and a.lead_id = b.lead_id
   and a.agent_id = b.agent_id and a.kind = b.kind and a.id > b.id;
create unique index if not exists approvals_one_pending_per_lead
  on approvals (lead_id, agent_id, kind) where status = 'pending' and lead_id is not null;
