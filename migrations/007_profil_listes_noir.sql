-- Profil membre, avatar, présence, favoris, souhaits, liste noire.

alter table membres add column if not exists email text not null default '';
alter table membres add column if not exists email_norm text generated always as (lower(email)) stored;
create unique index if not exists membres_email on membres (email_norm) where email <> '';

alter table membres add column if not exists bio text not null default '';
alter table membres add column if not exists avatar_sha1 text references objets(sha1);
alter table membres add column if not exists presence text not null default 'online';
alter table membres drop constraint if exists membres_presence_check;
alter table membres add constraint membres_presence_check
  check (presence in ('online', 'idle', 'dnd', 'invisible'));
alter table membres add column if not exists vu timestamptz;
alter table membres add column if not exists ip_empreinte text;

create table if not exists listes_membre (
  membre_id integer not null references membres(id) on delete cascade,
  jeu_id    integer not null references jeux(id) on delete cascade,
  genre     text not null check (genre in ('favori', 'souhait')),
  cree      timestamptz not null default now(),
  primary key (membre_id, jeu_id, genre)
);
create index if not exists listes_membre_jeu on listes_membre (jeu_id);

create table if not exists liste_noire (
  id           integer generated always as identity primary key,
  email_norm   text,
  ident_norm   text,
  ip_empreinte text,
  combo        text,
  paire_mail_pseudo text,
  paire_mail_ip     text,
  paire_pseudo_ip   text,
  motif        text not null default '',
  membre_id    integer references membres(id) on delete set null,
  cree         timestamptz not null default now(),
  check (
    email_norm is not null or ident_norm is not null or ip_empreinte is not null
    or combo is not null or paire_mail_pseudo is not null
    or paire_mail_ip is not null or paire_pseudo_ip is not null
  )
);
create index if not exists liste_noire_email on liste_noire (email_norm) where email_norm is not null;
create index if not exists liste_noire_ident on liste_noire (ident_norm) where ident_norm is not null;
create index if not exists liste_noire_ip on liste_noire (ip_empreinte) where ip_empreinte is not null;
create index if not exists liste_noire_combo on liste_noire (combo) where combo is not null;

create or replace function suivre_orphelins_avatars() returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' or tg_op = 'UPDATE' then
    if new.avatar_sha1 is not null then
      update objets set orphelin = null where sha1 = new.avatar_sha1 and orphelin is not null;
    end if;
  end if;
  if tg_op = 'UPDATE' or tg_op = 'DELETE' then
    if old.avatar_sha1 is not null and (tg_op = 'DELETE' or old.avatar_sha1 is distinct from new.avatar_sha1) then
      update objets o set orphelin = now()
       where o.sha1 = old.avatar_sha1 and o.orphelin is null
         and not exists (select 1 from membres m where m.avatar_sha1 = o.sha1)
         and not exists (select 1 from medias x where x.sha1 = o.sha1)
         and not exists (select 1 from medias_societes x where x.sha1 = o.sha1)
         and not exists (select 1 from medias_systemes x where x.sha1 = o.sha1);
    end if;
  end if;
  return coalesce(new, old);
end
$$;
drop trigger if exists membres_avatars_orphelins on membres;
create trigger membres_avatars_orphelins
  after insert or update of avatar_sha1 or delete on membres
  for each row execute function suivre_orphelins_avatars();
