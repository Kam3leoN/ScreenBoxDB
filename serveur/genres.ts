// Genres : liste, fiche et forme api2. L'identifiant est celui du catalogue de référence.
import type { Requetes } from './bd.js';
import { inconnu } from './erreurs.js';

/** Types de médias d'un genre, dans l'ordre d'affichage. */
/** `background-mini` : le fond réduit à 640 px (WebP) par npm run genres, pour les grilles. */
export const TYPES_GENRE = ['pictoliste', 'logo-monochrome', 'logo-monochrome-svg', 'logo', 'logo-svg', 'background', 'background-mini'] as const;
export type TypeGenre = (typeof TYPES_GENRE)[number];
/** Langues des noms relevés, le français d'abord. */
export const LANGUES_GENRE = ['fr', 'en', 'de', 'es', 'it', 'pt'] as const;

export const adresseMediaGenre = (adresse: string, id: number) => `${adresse}/api2/mediaGenre.php?media=${id}`;

export interface MediaGenre {
  id: number;
  type: TypeGenre;
  format: string;
  taille: number;
  sha1: string;
}
export interface Genre {
  id: number;
  parent_id: number | null;
  parent_nom: string | null;
  principal: boolean;
  code: string;
  ordre: number;
  nom: string;
  noms: Record<string, string>;
  /** Jeux recensés pour ce genre dans le catalogue de référence. */
  jeux_recenses: number | null;
  jeux: number;
  enfants: number;
  medias: MediaGenre[];
}

// Jeux de la base par genre, en comparant les noms normalisés (jeux.genre est un texte libre).
const COMPTES = `with comptes as (
  select normaliser(genre) as cle, count(*)::int as n from jeux where genre <> '' group by 1)`;
const CHAMPS = `g.id, g.parent_id, p.nom as parent_nom, g.principal, g.code, g.ordre, g.nom, g.noms, g.jeux_recenses,
  coalesce((select sum(c.n) from comptes c where c.cle = any(g.cles)), 0)::int as jeux,
  (select count(*) from genres e where e.parent_id = g.id)::int as enfants,
  coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'type', m.type, 'format', o.format, 'taille', o.taille, 'sha1', o.sha1)
                             order by array_position(array['pictoliste', 'logo-monochrome', 'logo-monochrome-svg', 'logo', 'logo-svg', 'background', 'background-mini'], m.type))
              from medias_genres m join objets o using (sha1) where m.genre_id = g.id and o.pret), '[]') as medias`;
const DEPUIS = 'from genres g left join genres p on p.id = g.parent_id';

/** Tous les genres, dans l'ordre de classement (chaque principal suivi de ses sous-genres). */
export async function listeGenres(bd: Requetes): Promise<Genre[]> {
  return (await bd.q(`${COMPTES} select ${CHAMPS} ${DEPUIS} order by g.ordre, g.id`)) as Genre[];
}

/** Fiche d'un genre : sous-genres, médias et jeux de la base. */
export async function ficheGenre(bd: Requetes, id: number) {
  const [g] = (await bd.q(`${COMPTES} select ${CHAMPS}, g.cles ${DEPUIS} where g.id = $1`, [id])) as (Genre & { cles: string[] })[];
  if (!g) throw inconnu('Genre inconnu.');
  const [sousGenres, jeux, systemes] = await Promise.all([
    bd.q(`${COMPTES} select ${CHAMPS} ${DEPUIS} where g.parent_id = $1 order by g.ordre, g.id`, [id]) as Promise<Genre[]>,
    bd.q(
      `select j.id, j.titre, j.systeme_id as systeme, s.nom as systeme_nom, j.annee
         from jeux j join systemes s on s.id = j.systeme_id
        where normaliser(j.genre) = any($1::text[]) order by j.titre_norm, j.id limit 200`,
      [g.cles],
    ),
    bd.q(
      `select s.id, s.nom, count(*)::int as jeux from jeux j join systemes s on s.id = j.systeme_id
        where normaliser(j.genre) = any($1::text[]) group by s.id order by jeux desc, s.nom limit 24`,
      [g.cles],
    ),
  ]);
  const { cles: _, ...fiche } = g;
  return { fiche, sousGenres, jeux, systemes };
}

/** Genres écrits sur des fiches de la base qui ne correspondent à aucun genre connu, dans aucune langue. */
export async function genresLibres(bd: Requetes): Promise<{ nom: string; jeux: number }[]> {
  return (await bd.q(
    `select j.genre as nom, count(*)::int as jeux from jeux j
      where j.genre <> '' and not exists (select 1 from genres g where g.cles @> array[normaliser(j.genre)])
      group by j.genre order by jeux desc, j.genre limit 200`,
  )) as { nom: string; jeux: number }[];
}

/** Clés normalisées d'un genre, pour filtrer les jeux. */
export async function clesGenre(bd: Requetes, id: number): Promise<{ nom: string; cles: string[] } | null> {
  const [g] = await bd.q('select nom, cles from genres where id = $1', [id]);
  return (g as { nom: string; cles: string[] } | undefined) ?? null;
}

/** Forme api2 de genresListe.php. */
export function publierGenre(g: Genre, adresse: string) {
  return {
    id: String(g.id),
    nomcourt: g.code,
    parentid: String(g.parent_id ?? 0),
    principale: g.principal ? '1' : '0',
    noms: LANGUES_GENRE.filter((l) => g.noms[l]).map((langue) => ({ langue, text: g.noms[langue]! })),
    jeux: String(g.jeux),
    jeux_recenses: g.jeux_recenses === null ? '' : String(g.jeux_recenses),
    medias: g.medias.map((m) => ({
      type: m.type, format: m.format, size: String(m.taille), sha1: m.sha1, url: adresseMediaGenre(adresse, m.id),
    })),
  };
}
