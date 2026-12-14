-- A equipe trabalha mesmo com o escritório fechado: a cada 10 minutos o Supabase chama a função "agentes".
-- O segredo interno (WORKER_SECRET) é colocado direto no painel na hora de criar o agendamento; não fica no repositório.
create extension if not exists pg_cron;
create extension if not exists pg_net;
-- select cron.schedule('agentes-rotina', '*/10 * * * *', $$
--   select net.http_post(
--     url := 'https://tbfghvlkmfdohezeqsxw.supabase.co/functions/v1/agentes',
--     headers := jsonb_build_object('Content-Type', 'application/json', 'x-worker-secret', '<WORKER_SECRET>'),
--     body := '{}'::jsonb)
-- $$);
