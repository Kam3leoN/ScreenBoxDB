// Aiguillage des adresses. Une seule fonction sert toute l'API : une seule réserve de connexions.
import { createHash, randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { Bd } from './bd.js';
import { type Config, LIMITES } from './config.js';
import { type Auteur, Ecriture, lireFiche } from './ecriture.js';
import { demande, ErreurApi, inconnu, traduire } from './erreurs.js';
import { Garde } from './garde.js';
import * as lecture from './lecture.js';
import * as m from './modeles.js';
import { egal, type Session, Sessions, verifierMotDePasse } from './securite.js';
import type { Stockage } from './stockage.js';

export interface Dependances {
  config: Config;
  bd: Bd;
  stockage: Stockage;
  /** Efface du CDN les réponses portant ces étiquettes. */
  purger?: (etiquettes: string[]) => Promise<unknown>;
  attendre?: (p: Promise<unknown>) => void;
  maintenant?: () => number;
  delaiUsage?: number;
}

const CORPS_MAX = 4 * 1024 ** 2;
const SURETE = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
  'Strict-Transport-Security': 'max-age=63072000; includeSubDomains',
};
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
  'Access-Control-Expose-Headers': 'Retry-After, X-Curseur-Suivant, Content-Length',
  'Cross-Origin-Resource-Policy': 'cross-origin',
};
const cache = (cdn: number, navigateur = 60) =>
  `public, max-age=${navigateur}, s-maxage=${cdn}, stale-while-revalidate=${cdn * 7}, stale-if-error=604800`;

export function creerApp(d: Dependances) {
  const { config, bd, stockage } = d;
  const maintenant = d.maintenant ?? Date.now;
  const attendre = d.attendre ?? (() => undefined);
  const garde = new Garde(bd, config.plafonds, config.parMinute, maintenant, attendre, d.delaiUsage);
  const ecriture = new Ecriture(bd, stockage, garde);
  const sessions = new Sessions(config.secret, config.hache);

  const json = (corps: unknown, statut = 200, entetes: Record<string, string> = {}) =>
    new Response(JSON.stringify(corps), {
      status: statut,
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...SURETE, ...entetes },
    });
  const purger = async (...etiquettes: string[]) => {
    try {
      await d.purger?.(etiquettes);
    } catch {
      /* Le cache expirera de lui-même. */
    }
  };
  const ip = (r: Request) =>
    (r.headers.get('x-vercel-forwarded-for') ?? r.headers.get('x-real-ip') ?? 'local').split(',')[0]!.trim();

  // ------------------------------------------------------------------ lecture publique

  async function publique(r: Request, url: URL): Promise<Response> {
    if (r.method === 'OPTIONS')
      return new Response(null, { status: 204, headers: { ...SURETE, ...CORS, 'Access-Control-Max-Age': '86400' } });
    if (r.method !== 'GET' && r.method !== 'HEAD')
      throw new ErreurApi(405, 'Lecture seule.', 'SBDB-DEMANDE', { Allow: 'GET, HEAD, OPTIONS' });
    garde.rythme(ip(r));
    const page = url.pathname.replace(/^\/api2\//, '').replace(/\.php$/, '');
    const p = url.searchParams;

    if (page === 'ssinfraInfos') {
      const u = await etat();
      garde.compter(1000);
      return json(
        { header: lecture.enTete, response: { serveurs: { etat: u.ouvert ? 'ouvert' : 'limite' }, ...u } },
        200, { ...CORS, 'Cache-Control': cache(60, 0) },
      );
    }
    if (page === 'mediaJeu') return media(r, p);

    await garde.verifierMois();
    const rendre = (texte: string, type: string, entetes: Record<string, string>) => {
      garde.compter(Buffer.byteLength(texte));
      return new Response(r.method === 'HEAD' ? null : texte, {
        headers: { ...SURETE, ...CORS, 'Content-Type': type, 'Vercel-Cache-Tag': 'fiches', ...entetes },
      });
    };
    const JSONT = 'application/json; charset=utf-8';
    const long = { 'Cache-Control': cache(86400) };
    switch (page) {
      case 'jeuInfos':
        return rendre(JSON.stringify(await lecture.jeuInfos(bd, p, config.adresse)), JSONT, long);
      case 'jeuRecherche':
        return rendre(JSON.stringify(await lecture.jeuRecherche(bd, p, config.adresse)), JSONT, long);
      case 'systemesListe':
        return rendre(JSON.stringify(await lecture.systemesListe(bd)), JSONT, long);
      case 'manifest':
        return rendre(JSON.stringify(await lecture.manifeste(bd, p, config.adresse)), JSONT, long);
      case 'export': {
        const format = p.get('format') || 'json';
        if (format !== 'json' && format !== 'csv') throw demande('format : json ou csv.');
        const e = await lecture.exporter(bd, p, config.adresse);
        const suite: Record<string, string> = e.suivant ? { 'X-Curseur-Suivant': e.suivant } : {};
        return format === 'csv'
          ? rendre(lecture.csv(e.fiches, config.adresse), 'text/csv; charset=utf-8', {
              ...long, ...suite, 'Content-Disposition': 'attachment; filename="screenbox-db.csv"',
            })
          : rendre(
              JSON.stringify({ header: lecture.enTete, response: { jeux: e.jeux, suivant: e.suivant } }), JSONT,
              { ...long, ...suite },
            );
      }
    }
    throw inconnu('Page inconnue.');
  }

  async function media(r: Request, p: URLSearchParams): Promise<Response> {
    const id = p.get('media') ?? '';
    if (!/^\d{1,9}$/.test(id)) throw demande('media doit être un nombre.');
    await garde.verifierMois();
    const [o] = await bd.q(
      `select o.cle, o.mime, o.taille, o.sha1, o.format, m.type from medias m join objets o using (sha1) where m.id = $1 and o.pret`,
      [Number(id)],
    );
    if (!o) throw inconnu('Média inconnu.');
    const etag = `"${o.sha1}"`;
    const entetes: Record<string, string> = {
      ...SURETE,
      ...CORS,
      'Content-Type': o.mime,
      'Content-Disposition': `inline; filename="${o.type}-${id}.${o.format}"`,
      'Cache-Control': 'public, max-age=31536000, s-maxage=31536000, immutable',
      'Vercel-Cache-Tag': `media-${id}`,
      ETag: etag,
    };
    if (r.headers.get('if-none-match') === etag) {
      garde.compter(0);
      return new Response(null, { status: 304, headers: entetes });
    }
    if (r.method === 'HEAD') {
      garde.compter(0);
      return new Response(null, { headers: { ...entetes, 'Content-Length': String(o.taille) } });
    }
    // Au-delà de 10 Mo le CDN ne garde rien : on sert alors par morceaux si le lecteur le demande.
    const gros = o.taille > 10 * 1024 ** 2;
    const plage = r.headers.get('range') ?? '';
    const morceau = gros && /^bytes=(\d+-\d*|-\d+)$/.test(plage) ? plage : undefined;
    await garde.verifierMois(o.taille);
    const l = await stockage.lire(o.cle, morceau);
    garde.compter(l.taille || o.taille);
    if (gros) entetes['Accept-Ranges'] = 'bytes';
    if (l.taille) entetes['Content-Length'] = String(l.taille);
    if (morceau && l.plage) entetes['Content-Range'] = l.plage;
    return new Response(l.corps, { status: morceau && l.plage ? 206 : 200, headers: entetes });
  }

  /** Consommation du mois face aux plafonds internes et aux limites gratuites. */
  async function etat() {
    const [u, t] = await Promise.all([garde.usage(), garde.tailles()]);
    const actuel = { demandes: u.demandes, octets: u.octets, calcul: u.calcul, base: t.base, stockage: t.stockage };
    const plafonds = config.plafonds;
    return {
      mois: u.mois,
      usage: { ...actuel, corbeille: t.corbeille, refus: u.refus },
      plafonds,
      limites: LIMITES,
      ouvert: actuel.demandes < plafonds.demandes && actuel.octets < plafonds.octets && actuel.calcul < plafonds.calcul,
      ajouts: actuel.base < plafonds.base && actuel.stockage < plafonds.stockage,
    };
  }

  // ------------------------------------------------------------------ administration

  async function lireCorps(r: Request): Promise<unknown> {
    if (!/^application\/json\b/i.test(r.headers.get('content-type') ?? '')) throw demande('Envoyez du JSON.');
    if (Number(r.headers.get('content-length') ?? 0) > CORPS_MAX) throw new ErreurApi(413, 'Envoi trop gros.', 'SBDB-DEMANDE');
    const t = await r.text();
    if (t.length > CORPS_MAX) throw new ErreurApi(413, 'Envoi trop gros.', 'SBDB-DEMANDE');
    try {
      return JSON.parse(t);
    } catch {
      throw demande('JSON illisible.');
    }
  }
  function valide<T extends z.ZodType>(modele: T, corps: unknown): z.output<T> {
    const r = modele.safeParse(corps);
    if (r.success) return r.data;
    const i = r.error.issues[0];
    throw demande(`${i?.path.length ? i.path.join('.') + ' : ' : ''}${i?.message ?? 'demande refusée'}`);
  }
  const corps = async <T extends z.ZodType>(r: Request, modele: T) => valide(modele, await lireCorps(r));

  function memeOrigine(r: Request) {
    const origine = r.headers.get('origin');
    const hote = r.headers.get('x-forwarded-host') ?? r.headers.get('host') ?? new URL(r.url).host;
    let vue = '';
    try {
      vue = new URL(origine ?? '').host;
    } catch {
      /* origine absente ou « null » */
    }
    if (!vue || vue !== hote) throw new ErreurApi(403, 'Demande venue d’un autre site.', 'SBDB-CSRF');
  }

  async function connexion(r: Request): Promise<Response> {
    memeOrigine(r);
    garde.rythme('connexion ' + ip(r), 20);
    const c = await corps(r, z.object({ identifiant: z.string().max(100), motdepasse: z.string().min(1).max(200) }));
    const qui = createHash('sha256').update(config.secret + ip(r)).digest('base64url');
    const [e] = await bd.q(
      `insert into essais as e (cle, nombre) values ($1, 1)
       on conflict (cle) do update set
         nombre = case when e.debut < now() - interval '15 minutes' then 1 else e.nombre + 1 end,
         debut = case when e.debut < now() - interval '15 minutes' then now() else e.debut end
       returning nombre`,
      [qui],
    );
    if (e!.nombre > 5)
      throw new ErreurApi(429, 'Trop d’essais. Attendez 15 minutes.', 'SBDB-ESSAIS', { 'Retry-After': '900' });
    // Les deux contrôles sont toujours faits : le temps de réponse ne dit pas lequel a échoué.
    const nom = egal(c.identifiant.trim().toLowerCase(), config.utilisateur.toLowerCase());
    const mot = await verifierMotDePasse(c.motdepasse, config.hache);
    if (!nom || !mot) throw new ErreurApi(401, 'Identifiant ou mot de passe incorrect.', 'SBDB-ACCES');
    await bd.q('delete from essais where cle = $1', [qui]);
    const { cookie, session } = sessions.ouvrir(maintenant());
    return json({ utilisateur: config.utilisateur, csrf: session.csrf }, 200, { 'Set-Cookie': cookie });
  }

  function identifier(r: Request): { auteur: Auteur; session: Session | null } {
    const porteur = /^Bearer\s+(\S+)$/i.exec(r.headers.get('authorization') ?? '')?.[1];
    if (porteur !== undefined) {
      if (egal(porteur, config.jeton)) return { auteur: 'screenbox', session: null };
      throw new ErreurApi(401, 'Jeton refusé.', 'SBDB-ACCES');
    }
    const session = sessions.lire(r.headers.get('cookie'), maintenant());
    if (!session) throw new ErreurApi(401, 'Connectez-vous.', 'SBDB-ACCES');
    return { auteur: 'admin', session };
  }

  async function admin(r: Request, url: URL): Promise<Response> {
    const chemin = url.pathname.replace(/^\/api\/admin\/?/, '').replace(/\/$/, '');
    const cas = `${r.method} ${chemin}`;
    if (cas === 'POST connexion') return connexion(r);
    if (Number(r.headers.get('content-length') ?? 0) > CORPS_MAX) throw new ErreurApi(413, 'Envoi trop gros.', 'SBDB-DEMANDE');
    garde.rythme('admin ' + ip(r), 1200);
    const { auteur, session } = identifier(r);
    if (session && r.method !== 'GET') {
      memeOrigine(r);
      if (!egal(r.headers.get('x-csrf') ?? '', session.csrf))
        throw new ErreurApi(403, 'Session à rafraîchir.', 'SBDB-CSRF');
    }
    garde.compter(2000);

    // ScreenBox : ces trois adresses seulement.
    switch (cas) {
      case 'GET moi':
        return json({ utilisateur: session ? config.utilisateur : 'ScreenBox', csrf: session?.csrf ?? null });
      case 'POST valider': {
        const v = await ecriture.valider(await corps(r, m.Validation));
        await purger('fiches');
        return json({ ok: true, ...v });
      }
      case 'POST valider/fin': {
        const f = await corps(r, m.FinValidation);
        if (!(await lireFiche(bd, f.jeu))) throw inconnu('Jeu inconnu.');
        const medias = await ecriture.terminer(f.jeu, f.medias, auteur, true);
        await purger('fiches');
        return json({ ok: medias.every((x) => x.etat === 'present'), jeu: f.jeu, medias });
      }
    }
    if (!session) throw new ErreurApi(403, 'Le jeton ne sert qu’à envoyer des fiches validées.', 'SBDB-ACCES');

    const p = url.searchParams;
    const fini = async (x: unknown, statut = 200, ...plus: string[]) => {
      await purger('fiches', ...plus);
      return json(x, statut);
    };
    switch (cas) {
      case 'POST deconnexion':
        return json({ ok: true }, 200, { 'Set-Cookie': Sessions.fermer });
      case 'GET tableau': {
        const menage = await ecriture.menage().catch(() => null);
        const [[n], parSysteme, recents, e] = await Promise.all([
          bd.q(`select (select count(*) from jeux)::int as jeux, (select count(*) from systemes)::int as systemes,
                  (select count(*) from roms)::int as roms,
                  (select count(*) from medias join objets using (sha1) where pret)::int as medias,
                  (select count(*) from jeux j where not exists
                    (select 1 from medias m where m.jeu_id = j.id and m.type = 'box-2D'))::int as sans_boite,
                  (select count(*) from jeux j where not exists
                    (select 1 from textes t where t.jeu_id = j.id))::int as sans_texte`),
          bd.q(`select s.id, s.nom, count(*)::int as jeux from jeux j join systemes s on s.id = j.systeme_id
                 group by s.id order by jeux desc, s.nom limit 8`),
          bd.q(`${LISTE} order by j.maj desc limit 6`),
          etat(),
        ]);
        return json({ nombres: n, parSysteme, recents, etat: e, menage });
      }
      case 'GET systemes':
        return json({
          systemes: await bd.q(`select s.id, s.nom, s.fabricant, s.categorie, s.annee, s.ordre, s.alias,
                                  (select count(*) from jeux j where j.systeme_id = s.id)::int as jeux
                                  from systemes s order by s.ordre, s.nom`),
        });
      case 'POST systemes':
        return fini(await ecriture.enregistrerSysteme(await corps(r, m.Systeme), true, auteur), 201);
      case 'GET jeux':
        return listeJeux(p);
      case 'POST jeux':
        return fini(await ecriture.enregistrer(await corps(r, m.Fiche), null, auteur), 201);
      case 'POST jeux/supprimer': {
        const choix = await corps(r, m.Suppression);
        const medias = await bd.q('select id from medias where $1::integer[] is null or jeu_id = any($1) limit 500', [
          'ids' in choix ? choix.ids : null,
        ]);
        return fini(await ecriture.supprimerJeux(choix, auteur), 200, ...medias.map((x) => `media-${x.id}`));
      }
      case 'GET journal': {
        const avant = Number(p.get('avant')) || Number.MAX_SAFE_INTEGER;
        const lots = await bd.q(
          `select lot, max(id) as dernier, max(date) as date, min(action) as action, min(cible) as cible, min(auteur) as auteur,
                  count(*)::int as nombre, bool_and(annule) as annule, (array_agg(titre order by id))[1:4] as titres,
                  (array_agg(resume order by id))[1] as resume, (array_agg(cible_id order by id))[1] as cible_id
             from journal group by lot having max(id) < $1 order by max(id) desc limit 40`,
          [avant],
        );
        return json({ lots, suivant: lots.length === 40 ? lots.at(-1)!.dernier : null });
      }
      case 'POST journal/annuler':
        return fini(await ecriture.annuler((await corps(r, z.object({ lot: z.uuid() }))).lot, auteur));
      case 'GET export': {
        const e = await lecture.exporter(bd, p, config.adresse);
        garde.compter(JSON.stringify(e.fiches).length);
        const systemes = Number(p.get('curseur') || 0)
          ? []
          : await bd.q('select id, nom, fabricant, categorie, annee, ordre, alias from systemes order by ordre, id');
        return json({ format: 'screenbox-db/1', systemes, fiches: e.fiches, suivant: e.suivant });
      }
      case 'POST import': {
        const c = (await lireCorps(r)) as { lot?: unknown };
        const lot = z.uuid().safeParse(c?.lot);
        return fini(await ecriture.importer(valide(m.Import, c), auteur, lot.success ? lot.data : randomUUID()));
      }
      case 'POST corbeille/vider':
        return json(await ecriture.viderCorbeille(0));
      case 'POST medias/fin': {
        const f = await corps(r, m.FinValidation);
        return fini({ medias: await ecriture.terminer(f.jeu, f.medias, auteur, false) });
      }
    }

    const [, objet, cleTexte, suite] = /^(jeux|systemes|medias)\/([a-z0-9-]{1,64})(\/medias)?$/.exec(chemin) ?? [];
    if (objet === 'systemes' && !suite) {
      if (r.method === 'DELETE') return fini(await ecriture.supprimerSysteme(cleTexte!, auteur));
      if (r.method === 'PUT') {
        const s = await corps(r, m.Systeme);
        if (s.id !== cleTexte) throw demande('L’identifiant d’un système ne change pas.');
        if (!(await bd.q('select 1 from systemes where id = $1', [s.id])).length) throw inconnu('Système inconnu.');
        return fini(await ecriture.enregistrerSysteme(s, false, auteur));
      }
    }
    const id = /^\d{1,9}$/.test(cleTexte ?? '') ? Number(cleTexte) : 0;
    if (objet === 'jeux' && id) {
      if (suite && r.method === 'POST') {
        const liste = await corps(r, z.object({ medias: z.array(m.Media).min(1).max(40) }));
        const medias = await ecriture.preparer(id, liste.medias, auteur, false);
        return fini({ medias });
      }
      if (!suite && r.method === 'GET') {
        const f = await lireFiche(bd, id);
        if (!f) throw inconnu('Jeu inconnu.');
        return json({ fiche: f });
      }
      if (!suite && r.method === 'PUT') return fini(await ecriture.enregistrer(await corps(r, m.Fiche), id, auteur));
      if (!suite && r.method === 'DELETE') {
        const medias = await bd.q('select id from medias where jeu_id = $1', [id]);
        const s = await ecriture.supprimerJeux({ ids: [id] }, auteur);
        if (!s.supprimes) throw inconnu('Jeu inconnu.');
        return fini(s, 200, ...medias.map((x) => `media-${x.id}`));
      }
    }
    if (objet === 'medias' && id && !suite) {
      if (r.method === 'DELETE') return fini(await ecriture.changerMedia(id, null, auteur), 200, `media-${id}`);
      if (r.method === 'PUT') {
        const c = await corps(r, z.object({ type: z.string().optional(), region: z.string().max(40).optional() }));
        return fini(await ecriture.changerMedia(id, { type: c.type, region: c.region && m.codeRegion(c.region) }, auteur));
      }
    }
    throw inconnu('Adresse inconnue.');
  }

  const LISTE = `select j.id, j.systeme_id as systeme, s.nom as systeme_nom, j.titre, j.region, j.annee, j.genre, j.developpeur,
      j.note, j.maj, (select count(*) from medias m join objets o using (sha1) where m.jeu_id = j.id and o.pret)::int as medias,
      (select m.id from medias m join objets o using (sha1) where m.jeu_id = j.id and o.pret and m.type in ('box-2D', 'box-3D')
        order by m.type, m.id limit 1) as boite
      from jeux j join systemes s on s.id = j.systeme_id`;
  const TRIS: Record<string, string> = {
    titre: 'j.titre_norm', systeme: 's.nom', annee: 'j.annee', note: 'j.note', maj: 'j.maj',
  };
  async function listeJeux(p: URLSearchParams) {
    const texte = (p.get('recherche') ?? '').replace(/\u0000/g, '').trim().slice(0, 200);
    const tri = TRIS[p.get('tri') ?? ''];
    const sens = p.get('sens') === 'desc' ? 'desc' : 'asc';
    const page = Math.min(Math.max(Number.parseInt(p.get('page') ?? '1', 10) || 1, 1), 100_000);
    const taille = 50;
    const manque = p.get('manque') ?? '';
    const ou = `where ($1 = '' or ${CHERCHE_ADMIN}) and ($2 = '' or j.systeme_id = $2)
      and ($3 <> 'texte' or not exists (select 1 from textes t where t.jeu_id = j.id))
      and ($3 in ('', 'texte') or not exists (select 1 from medias m where m.jeu_id = j.id and m.type = $3))`;
    const params = [m.cle(texte) ? texte : '', (p.get('systeme') ?? '').slice(0, 64), manque.slice(0, 40)];
    const ordre = tri ? `${tri} ${sens} nulls last, j.id` : texte ? lecture.PERTINENCE : 'j.titre_norm, j.id';
    const [jeux, [n]] = await Promise.all([
      bd.q(`${LISTE} ${ou} order by ${ordre} limit ${taille} offset ${(page - 1) * taille}`, params),
      bd.q(`select count(*)::int as n from jeux j ${ou}`, params),
    ]);
    return json({ jeux, total: n!.n, page, pages: Math.max(1, Math.ceil(n!.n / taille)) });
  }
  const CHERCHE_ADMIN = `(normaliser($1) <> '' and ${lecture.CHERCHE})`;

  return {
    garde,
    async traiter(r: Request): Promise<Response> {
      const url = new URL(r.url);
      const pub = url.pathname.startsWith('/api2/');
      try {
        if (pub) return await publique(r, url);
        if (url.pathname.startsWith('/api/admin')) return await admin(r, url);
        throw inconnu('Adresse inconnue.');
      } catch (brut) {
        const e = traduire(brut);
        // Ni requête, ni valeur, ni secret : seulement de quoi retrouver la panne.
        if (e.statut >= 500) console.error('erreur', url.pathname, e.code, (brut as any)?.code ?? (brut as any)?.name ?? '');
        if (pub && e.statut === 404) garde.compter(300);
        const connu = pub && e.statut === 404 && e.code === 'SBDB-INCONNU';
        return json(
          { header: { APIversion: lecture.enTete.APIversion, success: 'false', error: e.message }, code: e.code },
          e.statut,
          {
            ...(pub ? CORS : {}),
            ...(connu ? { 'Cache-Control': 'public, max-age=0, s-maxage=600', 'Vercel-Cache-Tag': 'fiches' } : {}),
            ...e.entetes,
          },
        );
      }
    },
  };
}
