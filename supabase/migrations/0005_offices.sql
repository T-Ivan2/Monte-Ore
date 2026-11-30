-- 0005: gli uffici diventano personali. Ogni utente ha i suoi; Smart working e Trasferta restano fissi per tutti.
-- Esegui una sola volta nello SQL Editor, dopo la 0004. Se è già stata applicata si ferma senza cambiare nulla.

do $$ begin
  if exists (select 1 from public.schema_migrations where version = '0005') then
    raise exception 'La migrazione 0005 è già stata applicata: non serve eseguirla di nuovo.';
  end if;
end $$;

-- Sigla: da 1 a 3 lettere o cifre maiuscole, mostrata nel calendario del mese.
create table public.offices (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null check (id ~ '^[a-z0-9][a-z0-9-]{0,39}$' and id not in ('smart', 'trasferta')),
  name text not null check (name = btrim(name) and char_length(name) between 1 and 40
    and lower(name) not in ('smart working', 'trasferta')),
  short text not null check (short ~ '^[A-Z0-9]{1,3}$'),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (user_id, id)
);
create unique index offices_user_name on public.offices (user_id, lower(name));

-- I due uffici che prima erano nel codice, per ogni utente esistente. Chi arriva dopo parte senza uffici.
insert into public.offices (user_id, id, name, short, created_at)
  select u.id, o.id, o.name, o.short, now() + o.n * interval '1 millisecond'
  from auth.users u
  cross join (values (1, 'torino', 'Ufficio Torino', 'TO'), (2, 'milano', 'Ufficio Milano', 'MI')) as o (n, id, name, short);

alter table public.offices enable row level security;
create policy "own offices" on public.offices for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, update, delete on public.offices to authenticated;
grant all on public.offices to service_role;

-- La sede del giorno è Smart working, Trasferta oppure uno degli uffici dell'utente.
-- Un ufficio usato in qualche giorno non si può eliminare: si archivia.
alter table public.day_places drop constraint if exists day_places_kind_check;
alter table public.day_places add constraint day_places_kind_check check (kind ~ '^[a-z0-9][a-z0-9-]{0,39}$');
alter table public.day_places
  add column office text generated always as (case when kind in ('smart', 'trasferta') then null else kind end) stored;
alter table public.day_places add constraint day_places_office_fkey
  foreign key (user_id, office) references public.offices (user_id, id) on delete restrict;

insert into public.schema_migrations (version) values ('0005');
