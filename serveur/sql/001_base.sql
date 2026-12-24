-- Une fiche = une ligne. Chacun ne voit et ne touche que ses fiches.
create table public.fiches (
  compte uuid not null default auth.uid() references auth.users(id) on delete cascade,
  famille text not null check (famille ~ '^[a-z]{2,20}$'),
  id text not null check (length(id) between 1 and 80),
  donnees jsonb not null check (jsonb_typeof(donnees) = 'object' and length(donnees::text) < 200000),
  maj timestamptz not null default clock_timestamp(),
  primary key (compte, famille, id)
);
create index fiches_maj on public.fiches (compte, maj);
alter table public.fiches enable row level security;
create policy lire on public.fiches for select to authenticated using (compte = (select auth.uid()));
create policy creer on public.fiches for insert to authenticated with check (compte = (select auth.uid()));
create policy modifier on public.fiches for update to authenticated using (compte = (select auth.uid())) with check (compte = (select auth.uid()));
-- Aucune règle « delete » : rien ne s'efface, on archive.
create function public.dater_fiche() returns trigger language plpgsql set search_path = '' as $$ begin new.maj := clock_timestamp(); return new; end $$;
create trigger dater before insert or update on public.fiches for each row execute function public.dater_fiche();

create table public.appareils (
  adresse text primary key check (adresse like 'https://%' and length(adresse) < 1000),
  compte uuid not null default auth.uid() references auth.users(id) on delete cascade,
  cle text not null check (length(cle) < 200), secret text not null check (length(secret) < 100),
  cree timestamptz not null default now()
);
alter table public.appareils enable row level security;
create policy lire on public.appareils for select to authenticated using (compte = (select auth.uid()));
create policy creer on public.appareils for insert to authenticated with check (compte = (select auth.uid()));
create policy modifier on public.appareils for update to authenticated using (compte = (select auth.uid())) with check (compte = (select auth.uid()));
create policy retirer on public.appareils for delete to authenticated using (compte = (select auth.uid()));

-- Ce que l'IA a coûté : visible par toi, écrit seulement par le serveur.
create table public.couts_ia (
  id bigint generated always as identity primary key,
  compte uuid not null references auth.users(id) on delete cascade,
  le timestamptz not null default now(), sujet text not null, dollars numeric(10,5) not null
);
create index couts_ia_compte on public.couts_ia (compte, le);
alter table public.couts_ia enable row level security;
create policy lire on public.couts_ia for select to authenticated using (compte = (select auth.uid()));

-- Réservé au serveur : aucune règle, donc personne d'autre n'y accède.
create table public.serveur (nom text primary key, valeur text not null);
create table public.envois (compte uuid not null references auth.users(id) on delete cascade, cle text not null, le timestamptz not null default now(), primary key (compte, cle));
create index envois_le on public.envois (le);
alter table public.serveur enable row level security;
alter table public.envois enable row level security;

revoke all on public.fiches, public.appareils, public.couts_ia, public.serveur, public.envois from anon, authenticated;
grant select, insert, update on public.fiches to authenticated;
grant select, insert, update, delete on public.appareils to authenticated;
grant select on public.couts_ia to authenticated;
grant select, insert, update, delete on public.fiches, public.appareils, public.couts_ia, public.serveur, public.envois to service_role;
insert into public.serveur values ('minuterie', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''));

-- Site personnel : un seul compte possible.
create function public.un_seul_compte() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(728114);
  if exists (select 1 from auth.users) then raise exception 'Ce site a déjà son compte.'; end if;
  return new;
end $$;
revoke execute on function public.un_seul_compte() from public, anon, authenticated;
create trigger un_seul_compte before insert on auth.users for each row execute function public.un_seul_compte();
