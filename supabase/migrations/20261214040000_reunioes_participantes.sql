-- Reuniões com quem você escolher, na sala de reunião ou na sua sala
alter table public.meetings
  add column if not exists participants text[],               -- null = todos
  add column if not exists place text not null default 'reuniao' check (place in ('reuniao', 'sala')),
  add column if not exists pending text[] not null default '{}', -- quem ainda vai responder (ex.: "todos confirmem")
  add column if not exists turn integer not null default 0;      -- reserva da vez de falar
