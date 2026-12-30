-- Noms de systèmes selon les lanceurs, et amitiés entre membres.

alter table systemes add column if not exists ss_id integer;
alter table systemes add column if not exists lanceurs jsonb not null default '{}'::jsonb;
create unique index if not exists systemes_ss on systemes (ss_id) where ss_id is not null;

create table amities (
  de      integer not null references membres(id) on delete cascade,
  vers    integer not null references membres(id) on delete cascade,
  statut  text not null check (statut in ('attente', 'accepte')),
  cree    timestamptz not null default now(),
  primary key (de, vers),
  check (de <> vers)
);
create index amities_vers on amities (vers, statut);

create or replace function fiche_systeme(p text) returns jsonb language sql stable as $$
  select jsonb_build_object(
    'id', s.id, 'nom', s.nom, 'fabricant', s.fabricant, 'fabricant_id', s.fabricant_id,
    'categorie', s.categorie, 'annee', s.annee, 'ordre', s.ordre, 'alias', to_jsonb(s.alias), 'cles', to_jsonb(s.cles),
    'ss_id', s.ss_id, 'lanceurs', coalesce(s.lanceurs, '{}'::jsonb),
    'jeux', (select count(*) from jeux j where j.systeme_id = s.id),
    'medias', coalesce((
      select jsonb_agg(jsonb_build_object('id', m.id, 'type', m.type, 'region', m.region, 'variante', m.variante,
                                          'sha1', m.sha1, 'format', o.format, 'taille', o.taille)
                       order by m.type, m.region, m.variante, m.id)
        from medias_systemes m join objets o using (sha1)
       where m.systeme_id = s.id and o.pret), '[]'))
  from systemes s where s.id = p
$$;

create or replace function annuler(ids bigint[], p_lot uuid, p_auteur text) returns integer language plpgsql as $$
declare
  l journal;
  actuel jsonb;
  total integer := 0;
  g text;
begin
  for l in select * from journal where id = any(ids) and not annule
            order by case when cible = 'systeme' then (case when avant is null then 2 else 0 end) else 1 end, id desc
  loop
    if l.cible = 'jeu' then
      actuel := fiche(l.cible_id::integer);
      if l.avant is null then delete from jeux where id = l.cible_id::integer;
      else perform poser(l.avant);
      end if;
    elsif l.cible = 'systeme' then
      actuel := fiche_systeme(l.cible_id);
      if l.avant is null then
        if exists (select 1 from jeux where systeme_id = l.cible_id) then
          raise exception 'Ce système contient des jeux.' using errcode = 'SB409';
        end if;
        delete from systemes where id = l.cible_id;
      else
        insert into systemes (id, nom, fabricant, fabricant_id, categorie, annee, ordre, alias, cles, ss_id, lanceurs)
        select l.avant->>'id', l.avant->>'nom', l.avant->>'fabricant', assurer_fabricant(l.avant->>'fabricant'),
               l.avant->>'categorie', (l.avant->>'annee')::smallint, (l.avant->>'ordre')::integer,
               array(select jsonb_array_elements_text(l.avant->'alias')),
               array(select jsonb_array_elements_text(l.avant->'cles')),
               (l.avant->>'ss_id')::integer,
               coalesce(l.avant->'lanceurs', '{}'::jsonb)
        on conflict (id) do update set nom = excluded.nom, fabricant = excluded.fabricant,
          fabricant_id = excluded.fabricant_id, categorie = excluded.categorie, annee = excluded.annee,
          ordre = excluded.ordre, alias = excluded.alias, cles = excluded.cles,
          ss_id = excluded.ss_id, lanceurs = excluded.lanceurs, maj = now();
      end if;
    elsif l.cible in ('fabricants', 'developpeurs', 'editeurs') then
      g := l.cible;
      actuel := fiche_societe(g, l.cible_id::integer);
      if l.avant is null then
        delete from medias_societes where genre = g and societe_id = l.cible_id::integer;
        if g = 'fabricants' then delete from fabricants where id = l.cible_id::integer;
        elsif g = 'developpeurs' then delete from developpeurs where id = l.cible_id::integer;
        else delete from editeurs where id = l.cible_id::integer;
        end if;
      else
        if g = 'fabricants' then
          insert into fabricants (id, nom, pays, annee, site, notes, ss_id, ss_nom, jeux_edites, jeux_developpes, hacks, scrape)
          values (l.cible_id::integer, l.avant->>'nom', coalesce(l.avant->>'pays', ''), (l.avant->>'annee')::smallint,
                  coalesce(l.avant->>'site', ''), coalesce(l.avant->>'notes', ''), (l.avant->>'ss_id')::integer,
                  coalesce(l.avant->>'ss_nom', ''), (l.avant->>'jeux_edites')::integer, (l.avant->>'jeux_developpes')::integer,
                  (l.avant->>'hacks')::integer, (l.avant->>'scrape')::timestamptz)
          on conflict (id) do update set nom = excluded.nom, pays = excluded.pays, annee = excluded.annee, site = excluded.site,
            notes = excluded.notes, ss_id = excluded.ss_id, ss_nom = excluded.ss_nom, jeux_edites = excluded.jeux_edites,
            jeux_developpes = excluded.jeux_developpes, hacks = excluded.hacks, scrape = excluded.scrape, maj = now();
        elsif g = 'developpeurs' then
          insert into developpeurs (id, nom, pays, annee, site, notes, ss_id, ss_nom, jeux_edites, jeux_developpes, hacks, scrape)
          values (l.cible_id::integer, l.avant->>'nom', coalesce(l.avant->>'pays', ''), (l.avant->>'annee')::smallint,
                  coalesce(l.avant->>'site', ''), coalesce(l.avant->>'notes', ''), (l.avant->>'ss_id')::integer,
                  coalesce(l.avant->>'ss_nom', ''), (l.avant->>'jeux_edites')::integer, (l.avant->>'jeux_developpes')::integer,
                  (l.avant->>'hacks')::integer, (l.avant->>'scrape')::timestamptz)
          on conflict (id) do update set nom = excluded.nom, pays = excluded.pays, annee = excluded.annee, site = excluded.site,
            notes = excluded.notes, ss_id = excluded.ss_id, ss_nom = excluded.ss_nom, jeux_edites = excluded.jeux_edites,
            jeux_developpes = excluded.jeux_developpes, hacks = excluded.hacks, scrape = excluded.scrape, maj = now();
        else
          insert into editeurs (id, nom, pays, annee, site, notes, ss_id, ss_nom, jeux_edites, jeux_developpes, hacks, scrape)
          values (l.cible_id::integer, l.avant->>'nom', coalesce(l.avant->>'pays', ''), (l.avant->>'annee')::smallint,
                  coalesce(l.avant->>'site', ''), coalesce(l.avant->>'notes', ''), (l.avant->>'ss_id')::integer,
                  coalesce(l.avant->>'ss_nom', ''), (l.avant->>'jeux_edites')::integer, (l.avant->>'jeux_developpes')::integer,
                  (l.avant->>'hacks')::integer, (l.avant->>'scrape')::timestamptz)
          on conflict (id) do update set nom = excluded.nom, pays = excluded.pays, annee = excluded.annee, site = excluded.site,
            notes = excluded.notes, ss_id = excluded.ss_id, ss_nom = excluded.ss_nom, jeux_edites = excluded.jeux_edites,
            jeux_developpes = excluded.jeux_developpes, hacks = excluded.hacks, scrape = excluded.scrape, maj = now();
        end if;
        delete from medias_societes where genre = g and societe_id = l.cible_id::integer;
        insert into medias_societes (id, genre, societe_id, type, sha1)
        select (x->>'id')::integer, g, l.cible_id::integer, x->>'type', x->>'sha1'
          from jsonb_array_elements(coalesce(l.avant->'medias', '[]')) x
          join objets o on o.sha1 = x->>'sha1' and o.pret
         where x->>'id' is not null
        on conflict (id) do nothing;
      end if;
    elsif l.cible = 'compagnies' then
      actuel := fiche_compagnie(l.cible_id::integer);
      if l.avant is null then
        delete from medias_societes where genre = 'compagnies' and societe_id = l.cible_id::integer;
        delete from compagnies where id = l.cible_id::integer;
      else
        insert into compagnies (id, nom, pays, annee, site, notes, ss_id, ss_nom, jeux_edites, jeux_developpes, hacks, logo, logo_mono, scrape)
        values (l.cible_id::integer, l.avant->>'nom', coalesce(l.avant->>'pays', ''), (l.avant->>'annee')::smallint,
                coalesce(l.avant->>'site', ''), coalesce(l.avant->>'notes', ''), (l.avant->>'ss_id')::integer,
                coalesce(l.avant->>'ss_nom', ''), (l.avant->>'jeux_edites')::integer, (l.avant->>'jeux_developpes')::integer,
                (l.avant->>'hacks')::integer, coalesce((l.avant->>'logo')::boolean, false),
                coalesce((l.avant->>'logo_mono')::boolean, false), (l.avant->>'scrape')::timestamptz)
        on conflict (id) do update set nom = excluded.nom, pays = excluded.pays, annee = excluded.annee, site = excluded.site,
          notes = excluded.notes, ss_id = excluded.ss_id, ss_nom = excluded.ss_nom, jeux_edites = excluded.jeux_edites,
          jeux_developpes = excluded.jeux_developpes, hacks = excluded.hacks, logo = excluded.logo,
          logo_mono = excluded.logo_mono, scrape = excluded.scrape, maj = now();
        delete from medias_societes where genre = 'compagnies' and societe_id = l.cible_id::integer;
        insert into medias_societes (id, genre, societe_id, type, sha1)
        select (x->>'id')::integer, 'compagnies', l.cible_id::integer, x->>'type', x->>'sha1'
          from jsonb_array_elements(coalesce(l.avant->'medias', '[]')) x
          join objets o on o.sha1 = x->>'sha1' and o.pret
         where x->>'id' is not null
        on conflict (id) do nothing;
      end if;
    end if;
    update journal set annule = true where id = l.id;
    insert into journal (lot, action, cible, cible_id, titre, resume, auteur, avant)
    values (p_lot, 'annuler', l.cible, l.cible_id, l.titre, 'Annule « ' || l.action || ' »', p_auteur, actuel);
    total := total + 1;
  end loop;
  return total;
end $$;
