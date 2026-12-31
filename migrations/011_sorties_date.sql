-- Date de sortie complète (JJ/MM/AAAA ou AAAA), en plus de l’année.

alter table sorties add column if not exists date text not null default '';

create or replace function fiche(p integer) returns jsonb language sql stable as $$
  select jsonb_build_object(
    'id', j.id, 'systeme', j.systeme_id, 'titre', j.titre, 'region', j.region, 'annee', j.annee,
    'joueurs', j.joueurs, 'developpeur', j.developpeur, 'editeur', j.editeur, 'genre', j.genre,
    'note', j.note, 'source', j.source, 'cree', j.cree, 'maj', j.maj,
    'developpeur_id', j.developpeur_id, 'editeur_id', j.editeur_id,
    'sorties', coalesce((select jsonb_agg(jsonb_build_object('region', s.region, 'titre', s.titre, 'annee', s.annee, 'date', s.date)
                                          order by s.region) from sorties s where s.jeu_id = j.id), '[]'),
    'textes', coalesce((select jsonb_object_agg(t.langue, t.texte) from textes t where t.jeu_id = j.id), '{}'),
    'roms', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'nom', r.nom, 'taille', r.taille, 'crc', r.crc,
                                                          'md5', r.md5, 'sha1', r.sha1, 'dump', r.dump, 'langues', to_jsonb(r.langues))
                                        order by r.nom_norm)
                        from roms r where r.jeu_id = j.id), '[]'),
    'medias', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'type', m.type, 'region', m.region,
                                                            'sha1', m.sha1, 'format', o.format, 'taille', o.taille)
                                         order by m.type, m.region, m.id)
                          from medias m join objets o using (sha1) where m.jeu_id = j.id and o.pret), '[]'))
  from jeux j where j.id = p
$$;

create or replace function poser(f jsonb) returns integer language plpgsql as $$
declare
  n integer := coalesce((f->>'id')::integer, nextval(pg_get_serial_sequence('jeux', 'id'))::integer);
  d text := coalesce(f->>'developpeur', '');
  e text := coalesce(f->>'editeur', '');
begin
  insert into jeux (id, systeme_id, titre, region, annee, joueurs, developpeur, editeur, genre, note, source, cree,
                    developpeur_id, editeur_id)
  values (n, f->>'systeme', f->>'titre', coalesce(f->>'region', 'wor'), (f->>'annee')::smallint,
          coalesce(f->>'joueurs', ''), d, e,
          coalesce(f->>'genre', ''), (f->>'note')::numeric, coalesce(f->>'source', ''),
          coalesce((f->>'cree')::timestamptz, now()), assurer_developpeur(d), assurer_editeur(e))
  on conflict (id) do update set
    systeme_id = excluded.systeme_id, titre = excluded.titre, region = excluded.region, annee = excluded.annee,
    joueurs = excluded.joueurs, developpeur = excluded.developpeur, editeur = excluded.editeur,
    genre = excluded.genre, note = excluded.note, source = excluded.source, maj = now(),
    developpeur_id = excluded.developpeur_id, editeur_id = excluded.editeur_id;

  delete from sorties where jeu_id = n;
  insert into sorties (jeu_id, region, titre, annee, date)
  select n, s->>'region', coalesce(s->>'titre', ''), (s->>'annee')::smallint, coalesce(s->>'date', '')
    from jsonb_array_elements(coalesce(f->'sorties', '[]')) s on conflict do nothing;

  delete from textes where jeu_id = n;
  insert into textes (jeu_id, langue, texte)
  select n, key, value from jsonb_each_text(coalesce(f->'textes', '{}')) where value <> '';

  delete from roms where jeu_id = n
     and nom_norm not in (select lower(r->>'nom') from jsonb_array_elements(coalesce(f->'roms', '[]')) r);
  insert into roms (jeu_id, systeme_id, nom, taille, crc, md5, sha1)
  select distinct on (lower(r->>'nom')) n, f->>'systeme', r->>'nom', (r->>'taille')::bigint, r->>'crc', r->>'md5', r->>'sha1'
    from jsonb_array_elements(coalesce(f->'roms', '[]')) r
  on conflict (systeme_id, nom_norm) do update set
    nom = excluded.nom, taille = excluded.taille, crc = excluded.crc, md5 = excluded.md5, sha1 = excluded.sha1
    where roms.jeu_id = n;

  delete from medias m using objets o
   where m.jeu_id = n and o.sha1 = m.sha1 and o.pret
     and m.id not in (select (x->>'id')::integer from jsonb_array_elements(coalesce(f->'medias', '[]')) x
                       where x->>'id' is not null);
  insert into medias (id, jeu_id, type, region, sha1)
  select (x->>'id')::integer, n, x->>'type', coalesce(x->>'region', 'wor'), x->>'sha1'
    from jsonb_array_elements(coalesce(f->'medias', '[]')) x
    join objets o on o.sha1 = x->>'sha1' and o.pret
   where x->>'id' is not null
  on conflict (id) do update set type = excluded.type, region = excluded.region where medias.jeu_id = n;
  return n;
end $$;
