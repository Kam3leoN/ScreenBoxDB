// Aiguillage des adresses. Une seule fonction sert toute l'API : une seule réserve de connexions.
import { createHash, randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { Bd } from './bd.js';
import { type Config, LIMITES } from './config.js';
import { type Auteur, Ecriture, lireFiche } from './ecriture.js';
import { demande, ErreurApi, inconnu, traduire } from './erreurs.js';
import { Garde } from './garde.js';
import * as genres from './genres.js';
import * as lecture from './lecture.js';
import * as m from './modeles.js';
import { egal, hacherMotDePasse, type Session, Sessions, verifierMotDePasse } from './securite.js';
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

type Membre = { id: number; identifiant: string; nom: string; role: 'admin' | 'premium' | 'membre'; actif: boolean; proprietaire: boolean; session_gen: number };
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
  const empreinteIp = (r: Request) => createHash('sha256').update(config.secret + ip(r)).digest('base64url');
  const empreinte = (v: string) => createHash('sha256').update(config.secret + v).digest('base64url');
  const presenceVue = (presence: string, soi: boolean) => (presence === 'invisible' && !soi ? 'offline' : presence);

  async function estBloque(email: string, identifiant: string, ipHash: string) {
    const mail = email.trim().toLowerCase();
    const pseudo = identifiant.trim().toLowerCase();
    const combo = empreinte(`${mail}|${pseudo}|${ipHash}`);
    const paires = [empreinte(`${mail}|${pseudo}`), empreinte(`${mail}|${ipHash}`), empreinte(`${pseudo}|${ipHash}`)];
    const [hit] = await bd.q(
      `select 1 from liste_noire
        where (email_norm is not null and email_norm = $1)
           or (ident_norm is not null and ident_norm = $2)
           or (ip_empreinte is not null and ip_empreinte = $3)
           or combo = $4
           or paire_mail_pseudo = $5 or paire_mail_ip = $6 or paire_pseudo_ip = $7
        limit 1`,
      [mail, pseudo, ipHash, combo, paires[0], paires[1], paires[2]],
    );
    return !!hit;
  }

  async function inscrireListeNoire(o: {
    email?: string; identifiant?: string; ip?: string | null; motif: string; membre?: number | null;
  }) {
    const mail = (o.email ?? '').trim().toLowerCase();
    const pseudo = (o.identifiant ?? '').trim().toLowerCase();
    const ipHash = o.ip ?? '';
    await bd.q(
      `insert into liste_noire (email_norm, ident_norm, ip_empreinte, combo, paire_mail_pseudo, paire_mail_ip, paire_pseudo_ip, motif, membre_id)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        mail || null,
        pseudo || null,
        ipHash || null,
        mail && pseudo && ipHash ? empreinte(`${mail}|${pseudo}|${ipHash}`) : null,
        mail && pseudo ? empreinte(`${mail}|${pseudo}`) : null,
        mail && ipHash ? empreinte(`${mail}|${ipHash}`) : null,
        pseudo && ipHash ? empreinte(`${pseudo}|${ipHash}`) : null,
        o.motif,
        o.membre ?? null,
      ],
    );
  }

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
    if (page === 'mediaSociete') return mediaSociete(r, p);
    if (page === 'mediaSysteme') return mediaSysteme(r, p);
    if (page === 'mediaGenre') return mediaGenre(r, p);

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
      case 'fabricantsListe':
      case 'developpeursListe':
      case 'editeursListe':
        return rendre(JSON.stringify(await lecture.societesListe(bd, page.replace(/Liste$/, '') as lecture.GenreSociete)), JSONT, long);
      case 'fabricantInfos':
      case 'developpeurInfos':
      case 'editeurInfos': {
        const id = p.get('id') ?? '';
        if (!/^\d{1,9}$/.test(id)) throw demande('id doit être un nombre.');
        const genre = ({ fabricantInfos: 'fabricants', developpeurInfos: 'developpeurs', editeurInfos: 'editeurs' } as const)[page];
        return rendre(JSON.stringify(await lecture.societeInfos(bd, genre, Number(id), config.adresse)), JSONT, long);
      }
      case 'genresListe': {
        const liste = (await genres.listeGenres(bd)).map((g) => genres.publierGenre(g, config.adresse));
        return rendre(JSON.stringify({ header: lecture.enTete, response: { genres: liste } }), JSONT, long);
      }
      case 'genreInfos': {
        const id = p.get('id') ?? p.get('genreid') ?? '';
        if (!/^\d{1,9}$/.test(id)) throw demande('id doit être un nombre.');
        const f = await genres.ficheGenre(bd, Number(id));
        const genre = {
          ...genres.publierGenre(f.fiche, config.adresse),
          parent: f.fiche.parent_id ? { id: String(f.fiche.parent_id), text: f.fiche.parent_nom ?? '' } : null,
          sousgenres: f.sousGenres.map((g) => genres.publierGenre(g, config.adresse)),
          systemes: f.systemes.map((s) => ({ id: s.id, text: s.nom, jeux: String(s.jeux) })),
          jeux_liste: f.jeux.map((j) => ({ id: String(j.id), titre: j.titre, systeme: { id: j.systeme, text: j.systeme_nom }, annee: j.annee === null ? '' : String(j.annee) })),
        };
        return rendre(JSON.stringify({ header: lecture.enTete, response: { genre } }), JSONT, long);
      }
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

  async function mediaSociete(r: Request, p: URLSearchParams): Promise<Response> {
    const id = p.get('media') ?? '';
    if (!/^\d{1,9}$/.test(id)) throw demande('media doit être un nombre.');
    await garde.verifierMois();
    const [o] = await bd.q(
      `select o.cle, o.mime, o.taille, o.sha1, o.format, m.type from medias_societes m join objets o using (sha1)
        where m.id = $1 and o.pret`,
      [Number(id)],
    );
    if (!o) throw inconnu('Média inconnu.');
    const vectoriel = o.format === 'svg';
    if (vectoriel) {
      const session = sessions.lire(r.headers.get('cookie'), maintenant());
      const [m] = session
        ? await bd.q('select role, actif, session_gen from membres where id = $1', [session.membre])
        : [];
      if (!m?.actif || m.session_gen !== session?.gen || (m.role !== 'admin' && m.role !== 'premium'))
        throw new ErreurApi(403, 'Fichier réservé aux membres premium.', 'SBDB-ACCES');
    }
    const etag = `"${o.sha1}"`;
    const entetes: Record<string, string> = {
      ...SURETE,
      ...CORS,
      'Content-Type': o.mime,
      'Content-Disposition': `inline; filename="${o.type}-${id}.${o.format}"`,
      'Cache-Control': vectoriel ? 'private, no-store' : 'public, max-age=31536000, s-maxage=31536000, immutable',
      'Vercel-Cache-Tag': `media-societe-${id}`,
      ETag: etag,
    };
    if (vectoriel) entetes['Content-Security-Policy'] = "default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:";
    if (r.headers.get('if-none-match') === etag) {
      garde.compter(0);
      return new Response(null, { status: 304, headers: entetes });
    }
    if (r.method === 'HEAD') {
      garde.compter(0);
      return new Response(null, { headers: { ...entetes, 'Content-Length': String(o.taille) } });
    }
    await garde.verifierMois(o.taille);
    const l = await stockage.lire(o.cle);
    garde.compter(l.taille || o.taille);
    if (l.taille) entetes['Content-Length'] = String(l.taille);
    return new Response(l.corps, { status: 200, headers: entetes });
  }

  async function mediaSysteme(r: Request, p: URLSearchParams): Promise<Response> {
    const id = p.get('media') ?? '';
    if (!/^\d{1,9}$/.test(id)) throw demande('media doit être un nombre.');
    await garde.verifierMois();
    const [o] = await bd.q(
      `select o.cle, o.mime, o.taille, o.sha1, o.format, m.type from medias_systemes m join objets o using (sha1)
        where m.id = $1 and o.pret`,
      [Number(id)],
    );
    if (!o) throw inconnu('Média inconnu.');
    if (o.format === 'svg' || o.format === 'ai') {
      const session = sessions.lire(r.headers.get('cookie'), maintenant());
      const [m] = session
        ? await bd.q('select role, actif, session_gen from membres where id = $1', [session.membre])
        : [];
      if (!m?.actif || m.session_gen !== session?.gen || (m.role !== 'admin' && m.role !== 'premium'))
        throw new ErreurApi(403, 'Fichier réservé aux membres premium.', 'SBDB-ACCES');
    }
    const etag = `"${o.sha1}"`;
    const entetes: Record<string, string> = {
      ...SURETE,
      ...CORS,
      'Content-Type': o.mime,
      'Content-Disposition': `${o.format === 'ai' ? 'attachment' : 'inline'}; filename="${o.type}-${id}.${o.format}"`,
      'Cache-Control': o.format === 'svg' || o.format === 'ai' ? 'private, no-store' : 'public, max-age=31536000, s-maxage=31536000, immutable',
      'Vercel-Cache-Tag': `media-systeme-${id}`,
      ETag: etag,
    };
    if (o.format === 'svg') entetes['Content-Security-Policy'] = "default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:";
    if (r.headers.get('if-none-match') === etag) {
      garde.compter(0);
      return new Response(null, { status: 304, headers: entetes });
    }
    if (r.method === 'HEAD') {
      garde.compter(0);
      return new Response(null, { headers: { ...entetes, 'Content-Length': String(o.taille) } });
    }
    await garde.verifierMois(o.taille);
    const l = await stockage.lire(o.cle);
    garde.compter(l.taille || o.taille);
    if (l.taille) entetes['Content-Length'] = String(l.taille);
    return new Response(l.corps, { status: 200, headers: entetes });
  }

  async function mediaGenre(r: Request, p: URLSearchParams): Promise<Response> {
    const id = p.get('media') ?? '';
    if (!/^\d{1,9}$/.test(id)) throw demande('media doit être un nombre.');
    await garde.verifierMois();
    const [o] = await bd.q(
      `select o.cle, o.mime, o.taille, o.sha1, o.format, m.type from medias_genres m join objets o using (sha1)
        where m.id = $1 and o.pret`,
      [Number(id)],
    );
    if (!o) throw inconnu('Média inconnu.');
    // Comme pour les systèmes : le vectoriel est réservé aux membres premium et à l'admin.
    const vectoriel = o.format === 'svg';
    if (vectoriel) {
      const session = sessions.lire(r.headers.get('cookie'), maintenant());
      const [m] = session
        ? await bd.q('select role, actif, session_gen from membres where id = $1', [session.membre])
        : [];
      if (!m?.actif || m.session_gen !== session?.gen || (m.role !== 'admin' && m.role !== 'premium'))
        throw new ErreurApi(403, 'Fichier réservé aux membres premium.', 'SBDB-ACCES');
    }
    const etag = `"${o.sha1}"`;
    const entetes: Record<string, string> = {
      ...SURETE,
      ...CORS,
      'Content-Type': o.mime,
      'Content-Disposition': `inline; filename="genre-${o.type}-${id}.${o.format}"`,
      'Cache-Control': vectoriel ? 'private, no-store' : 'public, max-age=31536000, s-maxage=31536000, immutable',
      'Vercel-Cache-Tag': `media-genre-${id}`,
      ETag: etag,
    };
    if (vectoriel) entetes['Content-Security-Policy'] = "default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:";
    if (r.headers.get('if-none-match') === etag) {
      garde.compter(0);
      return new Response(null, { status: 304, headers: entetes });
    }
    if (r.method === 'HEAD') {
      garde.compter(0);
      return new Response(null, { headers: { ...entetes, 'Content-Length': String(o.taille) } });
    }
    await garde.verifierMois(o.taille);
    const l = await stockage.lire(o.cle);
    garde.compter(l.taille || o.taille);
    if (l.taille) entetes['Content-Length'] = String(l.taille);
    return new Response(l.corps, { status: 200, headers: entetes });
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
    await assurerAdmin();
    const [membre] = await bd.q(
      'select id, identifiant, email, mot_de_passe, role, actif, session_gen from membres where ident_norm = lower($1)',
      [c.identifiant.trim()],
    );
    const mot = await verifierMotDePasse(c.motdepasse, membre?.mot_de_passe ?? config.hache);
    if (!membre || !membre.actif || !mot) throw new ErreurApi(401, 'Identifiant ou mot de passe incorrect.', 'SBDB-ACCES');
    if (await estBloque(membre.email ?? '', membre.identifiant, empreinteIp(r)))
      throw new ErreurApi(403, 'Ce compte ne peut pas se connecter.', 'SBDB-ACCES');
    await bd.q('update membres set ip_empreinte = $2, vu = now() where id = $1', [membre.id, empreinteIp(r)]);
    await bd.q('delete from essais where cle = $1', [qui]);
    const { cookie, session } = sessions.ouvrir(membre.id, membre.session_gen, maintenant());
    return json({ utilisateur: membre.identifiant, role: membre.role, csrf: session.csrf }, 200, { 'Set-Cookie': cookie });
  }

  async function inscription(r: Request): Promise<Response> {
    memeOrigine(r);
    garde.rythme('inscription ' + ip(r), 10);
    const c = await corps(r, m.Inscription);
    await assurerAdmin();
    if (await estBloque(c.email, c.identifiant, empreinteIp(r)))
      throw new ErreurApi(403, 'Cette inscription est refusée.', 'SBDB-ACCES');
    const [mailPris] = await bd.q('select id from membres where email_norm = lower($1)', [c.email]);
    if (mailPris) throw new ErreurApi(409, 'Cet e-mail est déjà utilisé.', 'SBDB-CONFLIT');
    const hache = await hacherMotDePasse(c.motdepasse);
    let cree: { id: number; identifiant: string; session_gen: number };
    try {
      const [n] = await bd.q(
        `insert into membres (identifiant, nom, email, mot_de_passe, role, ip_empreinte, vu)
         values ($1, $2, $3, $4, 'membre', $5, now())
         returning id, identifiant, session_gen`,
        [c.identifiant, c.nom, c.email, hache, empreinteIp(r)],
      );
      cree = n as { id: number; identifiant: string; session_gen: number };
    } catch {
      throw new ErreurApi(409, 'Cet identifiant est déjà pris.', 'SBDB-CONFLIT');
    }
    const { cookie, session } = sessions.ouvrir(cree.id, cree.session_gen, maintenant());
    return json({ utilisateur: cree.identifiant, role: 'membre', csrf: session.csrf }, 201, { 'Set-Cookie': cookie });
  }

  async function assurerAdmin() {
    const [n] = await bd.q('select count(*)::int as n from membres');
    if (n!.n) return;
    await bd.q(
      `insert into membres (identifiant, nom, mot_de_passe, role, proprietaire) values ($1, $1, $2, 'admin', true)
       on conflict (ident_norm) do nothing`,
      [config.utilisateur, config.hache],
    );
  }

  async function identifier(r: Request): Promise<{ auteur: Auteur; session: Session | null; membre: Membre | null }> {
    const porteur = /^Bearer\s+(\S+)$/i.exec(r.headers.get('authorization') ?? '')?.[1];
    if (porteur !== undefined) {
      if (egal(porteur, config.jeton)) return { auteur: 'screenbox', session: null, membre: null };
      throw new ErreurApi(401, 'Jeton refusé.', 'SBDB-ACCES');
    }
    const session = sessions.lire(r.headers.get('cookie'), maintenant());
    if (!session) throw new ErreurApi(401, 'Connectez-vous.', 'SBDB-ACCES');
    const [membre] = await bd.q(
      'select id, identifiant, nom, role, actif, proprietaire, session_gen from membres where id = $1',
      [session.membre],
    );
    if (!membre?.actif || membre.session_gen !== session.gen) throw new ErreurApi(401, 'Connectez-vous.', 'SBDB-ACCES');
    return { auteur: 'admin', session, membre: membre as Membre };
  }

  async function admin(r: Request, url: URL): Promise<Response> {
    const chemin = url.pathname.replace(/^\/api\/admin\/?/, '').replace(/\/$/, '');
    const cas = `${r.method} ${chemin}`;
    if (cas === 'POST connexion') return connexion(r);
    if (Number(r.headers.get('content-length') ?? 0) > CORPS_MAX) throw new ErreurApi(413, 'Envoi trop gros.', 'SBDB-DEMANDE');
    if (cas === 'POST inscription') return inscription(r);
    garde.rythme('admin ' + ip(r), 1200);
    const { auteur, session, membre } = await identifier(r);
    if (session && r.method !== 'GET') {
      memeOrigine(r);
      if (!egal(r.headers.get('x-csrf') ?? '', session.csrf))
        throw new ErreurApi(403, 'Session à rafraîchir.', 'SBDB-CSRF');
    }
    garde.compter(2000);

    // ScreenBox : ces trois adresses seulement.
    switch (cas) {
      case 'GET moi':
        return json({
          utilisateur: session ? membre!.identifiant : 'ScreenBox',
          role: membre?.role ?? 'screenbox',
          premium: membre?.role === 'admin' || membre?.role === 'premium',
          csrf: session?.csrf ?? null,
        });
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
    const adminSeul = membre!.role === 'admin';
    const premium = adminSeul || membre!.role === 'premium';

    const p = url.searchParams;
    const fini = async (x: unknown, statut = 200, ...plus: string[]) => {
      await purger('fiches', ...plus);
      return json(x, statut);
    };
    const lectureCatalogue =
      cas === 'GET jeux' || /^GET jeux\/\d{1,9}$/.test(cas) ||
      cas === 'GET systemes' || /^GET systemes\/[a-z0-9-]{1,64}$/.test(cas) ||
      cas === 'GET compagnies' || /^GET compagnies\/\d{1,9}$/.test(cas) ||
      cas === 'GET fabricants' || /^GET fabricants\/\d{1,9}$/.test(cas) ||
      cas === 'GET developpeurs' || /^GET developpeurs\/\d{1,9}$/.test(cas) ||
      cas === 'GET editeurs' || /^GET editeurs\/\d{1,9}$/.test(cas) ||
      cas === 'GET roms' || cas === 'GET genres' || /^GET genres\/\d{1,9}$/.test(cas);
    const membreLibre =
      cas === 'POST deconnexion' || cas === 'GET compte' || cas === 'POST compte/motdepasse' ||
      cas === 'PUT compte' || cas === 'POST compte/avatar' || cas === 'GET compte/listes' ||
      cas === 'POST compte/listes' || cas === 'GET compte/jeux' ||
      /^GET avatar\/\d{1,9}$/.test(cas) || /^DELETE compte\/listes\/\d{1,9}\/(favori|souhait)$/.test(cas) ||
      /^GET compte\/jeu\/\d{1,9}$/.test(cas) ||
      cas === 'GET amis' || cas === 'GET amis/cherche' || cas === 'POST amis' ||
      /^POST amis\/\d{1,9}\/(accepter|refuser)$/.test(cas) || /^DELETE amis\/\d{1,9}$/.test(cas) ||
      lectureCatalogue;
    if (!adminSeul && !membreLibre)
      throw new ErreurApi(403, 'Réservé à l’administrateur.', 'SBDB-ACCES');
    switch (cas) {
      case 'POST deconnexion':
        return json({ ok: true }, 200, { 'Set-Cookie': Sessions.fermer });
      case 'GET compte': {
        const [p] = await bd.q(
          `select id, identifiant, nom, email, bio, role, proprietaire, presence, avatar_sha1, actif
             from membres where id = $1`,
          [membre!.id],
        );
        await bd.q('update membres set vu = now() where id = $1', [membre!.id]);
        return json({
          id: p!.id, identifiant: p!.identifiant, nom: p!.nom, email: p!.email, bio: p!.bio, role: p!.role,
          proprietaire: p!.proprietaire, premium, presence: p!.presence,
          avatar: p!.avatar_sha1 ? `/api/admin/avatar/${p!.id}` : null,
        });
      }
      case 'PUT compte': {
        const c = await corps(r, m.ProfilMaj);
        if (c.email) {
          const [pris] = await bd.q('select id from membres where email_norm = lower($1) and id <> $2', [c.email, membre!.id]);
          if (pris) throw new ErreurApi(409, 'Cet e-mail est déjà utilisé.', 'SBDB-CONFLIT');
        }
        const [n] = await bd.q(
          `update membres set nom = coalesce($2, nom), bio = coalesce($3, bio), email = coalesce($4, email),
                  presence = coalesce($5, presence), maj = now()
            where id = $1
            returning id, identifiant, nom, email, bio, role, proprietaire, presence, avatar_sha1`,
          [membre!.id, c.nom ?? null, c.bio ?? null, c.email ?? null, c.presence ?? null],
        );
        return json({ ...n, avatar: n!.avatar_sha1 ? `/api/admin/avatar/${n!.id}` : null, premium });
      }
      case 'POST compte/avatar': {
        const brutAvatar = new Uint8Array(await r.arrayBuffer());
        if (!brutAvatar.length || brutAvatar.length > 1024 ** 2) throw new ErreurApi(413, 'Avatar trop gros (1 Mo maximum).', 'SBDB-DEMANDE');
        const format = m.reconnaitre(brutAvatar);
        if (format !== 'png' && format !== 'jpg' && format !== 'webp') throw demande('Avatar : PNG, JPEG ou WebP.');
        const sha1 = createHash('sha1').update(brutAvatar).digest('hex');
        const cle = `${sha1.slice(0, 2)}/${sha1}.${format}`;
        await stockage.ecrire(cle, brutAvatar, m.FORMATS[format]!);
        await bd.q(
          `insert into objets (sha1, cle, format, mime, taille, pret, orphelin) values ($1, $2, $3, $4, $5, true, null)
           on conflict (sha1) do update set pret = true, orphelin = null`,
          [sha1, cle, format, m.FORMATS[format], brutAvatar.length],
        );
        await bd.q('update membres set avatar_sha1 = $2, maj = now() where id = $1', [membre!.id, sha1]);
        return json({ avatar: `/api/admin/avatar/${membre!.id}` });
      }
      case 'GET compte/listes': {
        const lignes = await bd.q(
          `select l.genre, j.id, j.titre, j.systeme_id, j.annee
             from listes_membre l join jeux j on j.id = l.jeu_id
            where l.membre_id = $1 order by l.cree desc`,
          [membre!.id],
        );
        return json({
          favoris: lignes.filter((l) => l.genre === 'favori'),
          souhaits: lignes.filter((l) => l.genre === 'souhait'),
        });
      }
      case 'POST compte/listes': {
        const c = await corps(r, m.ListeJeu);
        const [jeu] = await bd.q('select id from jeux where id = $1', [c.jeu]);
        if (!jeu) throw inconnu('Jeu inconnu.');
        await bd.q(
          `insert into listes_membre (membre_id, jeu_id, genre) values ($1, $2, $3) on conflict do nothing`,
          [membre!.id, c.jeu, c.genre],
        );
        return json({ ok: true }, 201);
      }
      case 'GET compte/jeux': {
        const q = (p.get('q') ?? '').trim().slice(0, 60);
        if (q.length < 2) return json({ jeux: [] });
        return json({
          jeux: await bd.q(
            `select id, titre, systeme_id, annee from jeux
              where titre_norm like '%' || normaliser($1) || '%'
              order by titre_norm limit 20`,
            [q],
          ),
        });
      }
      case 'POST compte/motdepasse': {
        const c = await corps(r, m.MotDePasse);
        const [row] = await bd.q('select mot_de_passe from membres where id = $1', [membre!.id]);
        if (!row || !(await verifierMotDePasse(c.actuel, row.mot_de_passe)))
          throw new ErreurApi(400, 'Mot de passe actuel incorrect.', 'SBDB-ACCES');
        const hache = await hacherMotDePasse(c.nouveau);
        const [maj] = await bd.q(
          'update membres set mot_de_passe = $2, session_gen = session_gen + 1, maj = now() where id = $1 returning session_gen',
          [membre!.id, hache],
        );
        const { cookie, session: neuve } = sessions.ouvrir(membre!.id, maj!.session_gen, maintenant());
        return json({ ok: true, csrf: neuve.csrf }, 200, { 'Set-Cookie': cookie });
      }
      case 'GET amis': {
        const moi = membre!.id;
        const lignes = await bd.q(
          `select m.id, m.identifiant, m.nom, m.presence, m.avatar_sha1, a.statut, a.de, a.vers
             from amities a
             join membres m on m.id = case when a.de = $1 then a.vers else a.de end
            where (a.de = $1 or a.vers = $1) and m.actif
            order by m.ident_norm`,
          [moi],
        );
        const vue = (l: any) => ({
          id: l.id, identifiant: l.identifiant, nom: l.nom,
          presence: presenceVue(l.presence, false),
          avatar: l.avatar_sha1 ? `/api/admin/avatar/${l.id}` : null,
        });
        return json({
          amis: lignes.filter((l) => l.statut === 'accepte').map(vue),
          recues: lignes.filter((l) => l.statut === 'attente' && l.vers === moi).map(vue),
          envoyees: lignes.filter((l) => l.statut === 'attente' && l.de === moi).map(vue),
        });
      }
      case 'GET amis/cherche': {
        const q = (p.get('q') ?? '').trim().slice(0, 40);
        if (q.length < 2) return json({ membres: [] });
        return json({
          membres: await bd.q(
            `select id, identifiant, nom from membres
              where actif and id <> $1 and (ident_norm like $2 or lower(nom) like $2)
              order by ident_norm limit 20`,
            [membre!.id, `%${q.toLowerCase().replace(/[%_]/g, '')}%`],
          ),
        });
      }
      case 'POST amis': {
        const c = await corps(r, m.AmiDemande);
        const [cible] = await bd.q('select id, identifiant, nom, actif from membres where ident_norm = lower($1)', [c.identifiant]);
        if (!cible?.actif) throw inconnu('Membre inconnu.');
        if (cible.id === membre!.id) throw demande('On ne s’ajoute pas soi-même.');
        const [deja] = await bd.q(
          `select de, vers, statut from amities
            where (de = $1 and vers = $2) or (de = $2 and vers = $1)`,
          [membre!.id, cible.id],
        );
        if (deja?.statut === 'accepte') throw new ErreurApi(409, 'Vous êtes déjà amis.', 'SBDB-CONFLIT');
        if (deja?.statut === 'attente' && deja.de === membre!.id) throw new ErreurApi(409, 'Demande déjà envoyée.', 'SBDB-CONFLIT');
        if (deja?.statut === 'attente' && deja.vers === membre!.id) {
          await bd.q(`update amities set statut = 'accepte' where de = $1 and vers = $2`, [cible.id, membre!.id]);
          return json({ ok: true, statut: 'accepte' });
        }
        await bd.q(`insert into amities (de, vers, statut) values ($1, $2, 'attente')`, [membre!.id, cible.id]);
        return json({ ok: true, statut: 'attente' }, 201);
      }
      case 'GET membres': {
        if (!adminSeul) throw new ErreurApi(403, 'Réservé à l’administrateur.', 'SBDB-ACCES');
        const lignes = await bd.q(
          `select id, identifiant, nom, email, role, actif, proprietaire, presence, avatar_sha1, cree
             from membres order by ident_norm`,
        );
        return json({
          membres: lignes.map((m) => ({
            ...m,
            avatar: m.avatar_sha1 ? `/api/admin/avatar/${m.id}` : null,
          })),
        });
      }
      case 'GET liste-noire': {
        if (!adminSeul) throw new ErreurApi(403, 'Réservé à l’administrateur.', 'SBDB-ACCES');
        return json({
          entrees: await bd.q(
            `select id, email_norm, ident_norm, motif, membre_id, cree,
                    (ip_empreinte is not null) as ip, (combo is not null) as combo
               from liste_noire order by id desc limit 200`,
          ),
        });
      }
      case 'POST liste-noire': {
        if (!adminSeul) throw new ErreurApi(403, 'Réservé à l’administrateur.', 'SBDB-ACCES');
        const c = await corps(r, m.ListeNoireAjout);
        let email = c.email ?? '';
        let identifiant = c.identifiant ?? '';
        let ipHash: string | null = null;
        if (c.membre) {
          const [cible] = await bd.q('select id, identifiant, email, ip_empreinte, proprietaire from membres where id = $1', [c.membre]);
          if (!cible) throw inconnu('Membre inconnu.');
          if (cible.proprietaire) throw demande('Le propriétaire ne peut pas être bloqué.');
          email = email || cible.email;
          identifiant = identifiant || cible.identifiant;
          ipHash = cible.ip_empreinte;
          await bd.q('update membres set actif = false, session_gen = session_gen + 1, maj = now() where id = $1', [cible.id]);
        }
        if (!email && !identifiant && !ipHash) throw demande('Indiquez un e-mail, un pseudo ou un membre.');
        await inscrireListeNoire({ email, identifiant, ip: ipHash, motif: c.motif, membre: c.membre ?? null });
        return json({ ok: true }, 201);
      }
      case 'GET tableau': {
        if (!adminSeul) throw new ErreurApi(403, 'Réservé à l’administrateur.', 'SBDB-ACCES');
        const menage = await ecriture.menage().catch(() => null);
        const [[n], parSysteme, recents, e, nGenres] = await Promise.all([
          bd.q(`select (select count(*) from jeux)::int as jeux, (select count(*) from systemes)::int as systemes,
                  (select count(*) from fabricants)::int as fabricants, (select count(*) from developpeurs)::int as developpeurs,
                  (select count(*) from editeurs)::int as editeurs, (select count(*) from compagnies)::int as compagnies,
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
          bd.q('select count(*)::int as n from genres').then((x) => x[0]!.n as number, () => null),
        ]);
        return json({ nombres: { ...n, genres: nGenres }, parSysteme, recents, etat: e, menage });
      }
      case 'GET fabricants':
      case 'GET developpeurs':
      case 'GET editeurs': {
        const genre = chemin as lecture.GenreSociete;
        const t = genre;
        return json({
          [genre]: await bd.q(`select x.id, x.nom, x.pays, x.annee, x.site, x.notes, x.ss_id, x.ss_nom,
              x.jeux_edites, x.jeux_developpes, x.hacks, x.scrape,
              (select m.id from medias_societes m join objets o using (sha1)
                where m.genre = $1 and m.societe_id = x.id and m.type = 'logo' and o.pret limit 1) as logo,
              coalesce((
                select jsonb_agg(jsonb_build_object('id', m.id, 'type', m.type, 'format', o.format, 'taille', o.taille) order by m.type)
                  from medias_societes m join objets o using (sha1)
                 where m.genre = $1 and m.societe_id = x.id and o.pret
              ), '[]') as medias,
              (select count(*) from ${genre === 'fabricants' ? 'systemes' : 'jeux'} l
                where l.${genre === 'fabricants' ? 'fabricant_id' : genre === 'developpeurs' ? 'developpeur_id' : 'editeur_id'} = x.id)::int as nombre
              from ${t} x order by x.nom_norm, x.id`, [genre]),
        });
      }
      case 'GET compagnies':
        return listeCompagnies(p);
      case 'POST compagnies':
        return fini(await ecriture.enregistrerSociete('compagnies', await corps(r, m.Societe), null, auteur), 201);
      case 'GET roms':
        return listeRoms(p);
      case 'POST roms/lot':
        return fini(await ecriture.importerRoms(await corps(r, m.LotRoms), auteur), 201);
      case 'POST fabricants':
      case 'POST developpeurs':
      case 'POST editeurs':
        return fini(await ecriture.enregistrerSociete(chemin as lecture.GenreSociete, await corps(r, m.Societe), null, auteur), 201);
      case 'GET genres':
        {
        const [liste, libres] = await Promise.all([genres.listeGenres(bd), genres.genresLibres(bd)]);
        return json({ genres: liste, langues: genres.LANGUES_GENRE, libres });
      }
      case 'GET systemes':
        return json({
          systemes: await bd.q(`select s.id, s.nom, s.fabricant, s.fabricant_id, s.categorie, s.annee, s.ordre, s.alias, s.lanceurs, s.ss_id,
                                  (select count(*) from jeux j where j.systeme_id = s.id)::int as jeux,
                                  (select count(*) from roms r where r.systeme_id = s.id)::int as roms,
                                  coalesce(
                                    (select m.id from medias_systemes m join objets o using (sha1)
                                      where m.systeme_id = s.id and m.type in ('logo', 'wheel') and o.pret
                                        and o.format not in ('svg', 'ai')
                                      order by case m.type when 'logo' then 0 else 1 end, m.id limit 1),
                                    (select m.id from medias_societes m join objets o using (sha1)
                                      where m.genre = 'fabricants' and m.societe_id = s.fabricant_id and m.type = 'logo' and o.pret
                                      limit 1)
                                  ) as logo,
                                  exists(select 1 from medias_systemes m join objets o using (sha1)
                                          where m.systeme_id = s.id and m.type in ('logo', 'wheel') and o.pret
                                            and o.format not in ('svg', 'ai')) as logo_systeme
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

    const amiActe = /^amis\/(\d{1,9})\/(accepter|refuser)$/.exec(chemin);
    if (amiActe && r.method === 'POST') {
      const id = Number(amiActe[1]);
      const [lien] = await bd.q(`select de, vers, statut from amities where de = $1 and vers = $2`, [id, membre!.id]);
      if (!lien || lien.statut !== 'attente') throw inconnu('Demande inconnue.');
      if (amiActe[2] === 'accepter') await bd.q(`update amities set statut = 'accepte' where de = $1 and vers = $2`, [id, membre!.id]);
      else await bd.q(`delete from amities where de = $1 and vers = $2`, [id, membre!.id]);
      return json({ ok: true });
    }
    const amiLien = /^amis\/(\d{1,9})$/.exec(chemin);
    if (amiLien && r.method === 'DELETE') {
      const id = Number(amiLien[1]);
      await bd.q(`delete from amities where (de = $1 and vers = $2) or (de = $2 and vers = $1)`, [membre!.id, id]);
      return json({ ok: true });
    }
    const avatarVu = /^avatar\/(\d{1,9})$/.exec(chemin);
    if (avatarVu && r.method === 'GET') {
      const id = Number(avatarVu[1]);
      const [o] = await bd.q(
        `select o.cle, o.mime, o.taille, o.sha1 from membres m join objets o on o.sha1 = m.avatar_sha1
          where m.id = $1 and m.actif and o.pret`,
        [id],
      );
      if (!o) throw inconnu('Avatar inconnu.');
      const l = await stockage.lire(o.cle);
      return new Response(l.corps, {
        status: 200,
        headers: { ...SURETE, 'Content-Type': o.mime, 'Cache-Control': 'private, max-age=60', ETag: `"${o.sha1}"` },
      });
    }
    const listeRetrait = /^compte\/listes\/(\d{1,9})\/(favori|souhait)$/.exec(chemin);
    if (listeRetrait && r.method === 'DELETE') {
      await bd.q('delete from listes_membre where membre_id = $1 and jeu_id = $2 and genre = $3', [
        membre!.id, Number(listeRetrait[1]), listeRetrait[2],
      ]);
      return json({ ok: true });
    }
    const jeuMembre = /^compte\/jeu\/(\d{1,9})$/.exec(chemin);
    if (jeuMembre && r.method === 'GET') {
      const [j] = await bd.q('select id, titre, systeme_id, annee, genre from jeux where id = $1', [Number(jeuMembre[1])]);
      if (!j) throw inconnu('Jeu inconnu.');
      return json(j);
    }
    const noireId = /^liste-noire\/(\d{1,9})$/.exec(chemin);
    if (noireId && r.method === 'DELETE') {
      if (!adminSeul) throw new ErreurApi(403, 'Réservé à l’administrateur.', 'SBDB-ACCES');
      await bd.q('delete from liste_noire where id = $1', [Number(noireId[1])]);
      return json({ ok: true });
    }
    const majMembre = /^membres\/(\d{1,9})$/.exec(chemin);
    if (majMembre) {
      if (!adminSeul) throw new ErreurApi(403, 'Réservé à l’administrateur.', 'SBDB-ACCES');
      const id = Number(majMembre[1]);
      if (r.method === 'PUT') {
        const c = await corps(r, m.MembreMaj);
        const [cible] = await bd.q('select id, identifiant, email, ip_empreinte, proprietaire, role from membres where id = $1', [id]);
        if (!cible) throw inconnu('Membre inconnu.');
        if (cible.proprietaire && c.role && c.role !== 'admin') throw demande('Le propriétaire reste administrateur.');
        if (cible.proprietaire && c.actif === false) throw demande('Le propriétaire ne peut pas être désactivé.');
        const [n] = await bd.q(
          `update membres set nom = coalesce($2, nom), role = coalesce($3, role), actif = coalesce($4, actif),
                  session_gen = case when $4 = false then session_gen + 1 else session_gen end, maj = now()
            where id = $1 returning id, identifiant, nom, role, actif, proprietaire`,
          [id, c.nom ?? null, c.role ?? null, c.actif ?? null],
        );
        if (c.actif === false)
          await inscrireListeNoire({
            email: cible.email, identifiant: cible.identifiant, ip: cible.ip_empreinte,
            motif: 'Compte désactivé', membre: cible.id,
          });
        return json(n);
      }
    }
    const genreVu = /^genres\/(\d{1,9})$/.exec(chemin);
    if (genreVu && r.method === 'GET') return json(await genres.ficheGenre(bd, Number(genreVu[1])));
    const mediaSys = /^medias-systemes\/(\d{1,9})$/.exec(chemin);
    if (mediaSys && r.method === 'DELETE') {
      if (!adminSeul) throw new ErreurApi(403, 'Réservé à l’administrateur.', 'SBDB-ACCES');
      return fini(await ecriture.supprimerMediaSysteme(Number(mediaSys[1])), 200, `media-systeme-${mediaSys[1]}`);
    }
    const societe = /^(fabricants|developpeurs|editeurs|compagnies)\/(\d{1,9})$/.exec(chemin);
    if (societe) {
      const genre = societe[1] as lecture.GenreFiche, id = Number(societe[2]);
      if (r.method === 'GET') {
        if (genre === 'compagnies') {
          const [f] = await bd.q('select fiche_compagnie($1) as f', [id]);
          if (!f?.f) throw inconnu('Fiche inconnue.');
          return json({ fiche: f.f, ...(await lecture.liensCompagnie(bd, id)) });
        }
        const [f] = await bd.q('select fiche_societe($1, $2) as f', [genre, id]);
        if (!f?.f) throw inconnu('Fiche inconnue.');
        return json({ fiche: f.f, ...(await lecture.liensSociete(bd, genre as lecture.GenreSociete, id)) });
      }
      if (r.method === 'PUT') return fini(await ecriture.enregistrerSociete(genre, await corps(r, m.Societe), id, auteur));
      if (r.method === 'DELETE') return fini(await ecriture.supprimerSociete(genre, id, auteur));
    }
    if (!adminSeul && !membreLibre)
      throw new ErreurApi(403, 'Réservé à l’administrateur.', 'SBDB-ACCES');
    const finSys = /^systemes\/([a-z0-9-]{1,64})\/medias\/fin$/.exec(chemin);
    if (finSys && r.method === 'POST') {
      const f = await corps(r, z.object({ medias: z.array(z.string().regex(/^[0-9a-f]{40}$/)).max(40).optional() }));
      return fini({ medias: await ecriture.terminerSysteme(finSys[1]!, f.medias) });
    }
    const [, objet, cleTexte, suite] = /^(jeux|systemes|medias)\/([a-z0-9-]{1,64})(\/medias)?$/.exec(chemin) ?? [];
    if (objet === 'systemes' && suite && r.method === 'POST') {
      const liste = await corps(r, z.object({ medias: z.array(m.MediaSysteme).min(1).max(40) }));
      return fini({ medias: await ecriture.preparerSysteme(cleTexte!, liste.medias, premium) });
    }
    if (objet === 'systemes' && !suite) {
      if (r.method === 'GET') {
        const [f] = await bd.q('select fiche_systeme($1) as f', [cleTexte]);
        if (!f?.f) throw inconnu('Système inconnu.');
        return json({ fiche: f.f });
      }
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

  const LISTE = `select j.id, j.systeme_id as systeme, s.nom as systeme_nom, j.titre, j.region, j.annee, j.genre, j.joueurs,
      j.developpeur, j.editeur, j.note, j.maj, (select count(*) from medias m join objets o using (sha1) where m.jeu_id = j.id and o.pret)::int as medias,
      (select m.id from medias m join objets o using (sha1) where m.jeu_id = j.id and o.pret and m.type in ('box-2D', 'box-3D')
        order by m.type, m.id limit 1) as boite
      from jeux j join systemes s on s.id = j.systeme_id`;
  const TRIS: Record<string, string> = {
    titre: 'j.titre_norm', systeme: 's.nom', annee: 'j.annee', note: 'j.note', maj: 'j.maj',
  };
  const pageDe = (p: URLSearchParams) => Math.min(Math.max(Number.parseInt(p.get('page') ?? '1', 10) || 1, 1), 100_000);
  const alphaDe = (p: URLSearchParams) => {
    const a = (p.get('alpha') ?? '').toUpperCase();
    return a === '0' || /^[A-Z]$/.test(a) ? a : '';
  };
  const filtreAlpha = (col: string, n: number) =>
    `($${n} = '' or ($${n} = '0' and ${col} !~ '^[a-z]') or ($${n} <> '0' and ${col} like lower($${n}) || '%'))`;
  const comptesLettres = async (from: string, ou: string, params: unknown[], col: string) => {
    const rows = await bd.q(
      `select case when ${col} ~ '^[a-z]' then upper(left(${col}, 1)) else '0' end as l, count(*)::int as n
         ${from} ${ou} group by 1`,
      params,
    );
    const lettres: Record<string, number> = { '': 0 };
    for (const r of rows) {
      lettres[r.l] = r.n;
      lettres[''] += r.n;
    }
    return lettres;
  };

  async function listeCompagnies(p: URLSearchParams) {
    const texte = (p.get('recherche') ?? '').replace(/\u0000/g, '').trim().slice(0, 200);
    const page = pageDe(p);
    const taille = 200;
    const params = [texte, alphaDe(p)];
    const ou = `where ($1 = '' or c.nom_norm like '%' || normaliser($1) || '%' or c.ss_nom ilike '%' || $1 || '%')
      and ($2 = '' or ($2 = '0' and c.nom !~ '^[[:alpha:]]') or ($2 <> '0' and lower(c.nom_norm) like lower($2) || '%'))`;
    const ouLettres = `where ($1 = '' or c.nom_norm like '%' || normaliser($1) || '%' or c.ss_nom ilike '%' || $1 || '%')`;
    const [compagnies, [n], lettres] = await Promise.all([
      bd.q(
        `select c.id, c.nom, c.pays, c.annee, c.site, c.ss_id, c.ss_nom, c.jeux_edites, c.jeux_developpes, c.hacks, c.logo, c.logo_mono,
                (select m.id from medias_societes m join objets o using (sha1)
                  where m.genre = 'compagnies' and m.societe_id = c.id and m.type = 'logo' and o.pret limit 1) as logo_id,
                coalesce((
                  select jsonb_agg(jsonb_build_object('id', m.id, 'type', m.type, 'format', o.format, 'taille', o.taille) order by m.type)
                    from medias_societes m join objets o using (sha1)
                   where m.genre = 'compagnies' and m.societe_id = c.id and o.pret
                ), '[]') as medias
           from compagnies c ${ou} order by c.nom_norm, c.id limit ${taille} offset ${(page - 1) * taille}`,
        params,
      ),
      bd.q(`select count(*)::int as n from compagnies c ${ou}`, params),
      comptesLettres('from compagnies c', ouLettres, [texte], 'c.nom_norm'),
    ]);
    return json({ compagnies, total: n!.n, page, pages: Math.max(1, Math.ceil(n!.n / taille)), taille, lettres });
  }

  async function listeRoms(p: URLSearchParams) {
    const texte = (p.get('recherche') ?? '').replace(/\u0000/g, '').trim().slice(0, 200);
    const systeme = (p.get('systeme') ?? '').slice(0, 64);
    const page = pageDe(p);
    const taille = 50;
    const dump = (p.get('dump') ?? '').slice(0, 20);
    const langue = (p.get('langue') ?? '').slice(0, 12);
    const params = [texte, systeme, alphaDe(p), dump, langue];
    const filtreDump = (n: number) => `($${n} = '' or r.dump = $${n})`;
    const filtreLangue = (n: number) => `($${n} = '' or ($${n} = 'multi' and cardinality(r.langues) > 1) or ($${n} = 'mono' and cardinality(r.langues) = 1)
        or ($${n} = 'sans' and cardinality(r.langues) = 0) or ($${n} <> 'multi' and $${n} <> 'mono' and $${n} <> 'sans' and $${n} = any(r.langues)))`;
    const ou = `where ($1 = '' or r.nom_norm like '%' || lower($1) || '%' or j.titre_norm like '%' || normaliser($1) || '%'
        or r.crc = lower($1) or r.md5 = lower($1) or r.sha1 = lower($1))
      and ($2 = '' or r.systeme_id = $2)
      and ${filtreDump(4)} and ${filtreLangue(5)}
      and ${filtreAlpha('r.nom_norm', 3)}`;
    const ouLettres = `where ($1 = '' or r.nom_norm like '%' || lower($1) || '%' or j.titre_norm like '%' || normaliser($1) || '%'
        or r.crc = lower($1) or r.md5 = lower($1) or r.sha1 = lower($1))
      and ($2 = '' or r.systeme_id = $2)
      and ${filtreDump(3)} and ${filtreLangue(4)}`;
    const [roms, [n], lettres] = await Promise.all([
      bd.q(
        `select r.id, r.nom, r.taille, r.crc, r.md5, r.sha1, r.dump, r.langues, r.systeme_id, s.nom as systeme_nom, j.id as jeu_id, j.titre
           from roms r join jeux j on j.id = r.jeu_id join systemes s on s.id = r.systeme_id
           ${ou} order by r.nom_norm, r.id limit ${taille} offset ${(page - 1) * taille}`,
        params,
      ),
      bd.q(`select count(*)::int as n from roms r join jeux j on j.id = r.jeu_id ${ou}`, params),
      comptesLettres('from roms r join jeux j on j.id = r.jeu_id', ouLettres, [texte, systeme, dump, langue], 'r.nom_norm'),
    ]);
    return json({ roms, total: n!.n, page, pages: Math.max(1, Math.ceil(n!.n / taille)), lettres });
  }

  async function listeJeux(p: URLSearchParams) {
    const texte = (p.get('recherche') ?? '').replace(/\u0000/g, '').trim().slice(0, 200);
    const tri = TRIS[p.get('tri') ?? ''];
    const sens = p.get('sens') === 'desc' ? 'desc' : 'asc';
    const page = Math.min(Math.max(Number.parseInt(p.get('page') ?? '1', 10) || 1, 1), 100_000);
    const taille = 50;
    const manque = p.get('manque') ?? '';
    const dump = (p.get('dump') ?? '').slice(0, 20);
    const langue = (p.get('langue') ?? '').slice(0, 12);
    const filtreDump = (d: number) => `($${d} = '' or exists (select 1 from roms r where r.jeu_id = j.id and r.dump = $${d}))`;
    const filtreLangue = (d: number) => `($${d} = '' or exists (select 1 from roms r where r.jeu_id = j.id and (
        ($${d} = 'multi' and cardinality(r.langues) > 1) or ($${d} = 'mono' and cardinality(r.langues) = 1)
        or ($${d} = 'sans' and cardinality(r.langues) = 0) or ($${d} <> 'multi' and $${d} <> 'mono' and $${d} <> 'sans' and $${d} = any(r.langues)))))`;
    const genreTexte = (p.get('genre') ?? '').slice(0, 200);
    const genreId = /^\d{1,9}$/.test(genreTexte) ? Number(genreTexte) : 0;
    const genre = genreId ? await genres.clesGenre(bd, genreId) : null;
    if (genreId && !genre) throw inconnu('Genre inconnu.');
    const base = (d: number, l: number, g: number) => `where ($1 = '' or ${CHERCHE_ADMIN}) and ($2 = '' or j.systeme_id = $2)
      and ($3 <> 'texte' or not exists (select 1 from textes t where t.jeu_id = j.id))
      and ($3 in ('', 'texte') or not exists (select 1 from medias m where m.jeu_id = j.id and m.type = $3))
      and ($4 = '' or j.developpeur_id = nullif($4, '')::integer) and ($5 = '' or j.editeur_id = nullif($5, '')::integer)
      and ($${g} = '' or j.genre = $${g}) and ($${g + 1}::text[] is null or normaliser(j.genre) = any($${g + 1}::text[]))
      and ${filtreDump(d)} and ${filtreLangue(l)}`;
    const ouBase = base(7, 8, 9);
    const ouLettres = base(6, 7, 8);
    const ou = `${ouBase} and ${filtreAlpha('j.titre_norm', 6)}`;
    const nombre = (n: string) => (/^\d{1,9}$/.test(p.get(n) ?? '') ? p.get(n)! : '');
    const params = [m.cle(texte) ? texte : '', (p.get('systeme') ?? '').slice(0, 64), manque.slice(0, 40), nombre('developpeur'), nombre('editeur'), alphaDe(p), dump, langue, genreId ? '' : genreTexte, genre?.cles ?? null];
    const ordre = tri ? `${tri} ${sens} nulls last, j.id` : texte ? lecture.PERTINENCE : 'j.titre_norm, j.id';
    const [jeux, [n], lettres] = await Promise.all([
      bd.q(`${LISTE} ${ou} order by ${ordre} limit ${taille} offset ${(page - 1) * taille}`, params),
      bd.q(`select count(*)::int as n from jeux j ${ou}`, params),
      comptesLettres('from jeux j', ouLettres, [params[0], params[1], params[2], params[3], params[4], dump, langue, params[8], params[9]], 'j.titre_norm'),
    ]);
    return json({
      jeux, total: n!.n, page, pages: Math.max(1, Math.ceil(n!.n / taille)), lettres,
      genre: genre ? { id: genreId, nom: genre.nom } : null,
    });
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
