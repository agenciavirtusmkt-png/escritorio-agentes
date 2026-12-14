-- Enquanto um agente está falando, outra rodada não começa outra fala (evita respostas repetidas)
alter table public.meetings add column if not exists busy_until timestamptz;
