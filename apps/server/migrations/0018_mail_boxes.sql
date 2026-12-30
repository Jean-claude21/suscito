-- The addresses a company already has, whose messages are sent on to it. The single address made for it
-- before was never opened to anyone.
alter table companies drop column mail_box;
create table mail_boxes (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references companies (id) on delete cascade,
  address text not null check (length(address) between 3 and 254 and address = lower(address)),
  -- Where the messages are sent on, before the @.
  local text not null unique check (local ~ '^[a-z0-9-]{8,60}$'),
  via text not null check (via in ('gmail', 'outlook', 'other')),
  -- `tried`: what was sent there came back. Nothing is read before `on`.
  state text not null default 'waiting' check (state in ('waiting', 'tried', 'on')),
  trial text,
  tried_at timestamptz,
  -- What the mail service of the person asks to confirm: {code, link}.
  confirm jsonb,
  -- The step that reads what comes. None: a person does.
  attribution_id uuid,
  settings jsonb not null default '{}' check (jsonb_typeof(settings) = 'object'),
  created_at timestamptz not null default now(),
  unique (space_id, address)
);
alter table mail_boxes enable row level security;
alter table mail_boxes force row level security;
create policy mail_boxes_space on mail_boxes using (kete_system() or space_id = kete_space())
  with check (kete_system() or space_id = kete_space());
