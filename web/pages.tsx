// Accueil, systèmes, journal et données.
import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { adresseMedia, adresseMediaSociete, api, compte, nb, octets, pluriel, quand, useApi } from './api';
import { Alphas, annoncer, Attente, Bouton, BoutonIcone, Champ, Choix, comptesLettres, confirmer, confirmerSuppression, Dialogue, Icone, Jauge, lettreDe, Panne, signaler, Vide, Zone } from './composants';
import { ImportRoms } from './import-roms';
import { FiltresDump, GrilleSystemes, logoSysteme, Prefitres } from './nav';
import { EditerSysteme } from './systeme';
import { type Avance, dateFichier, enregistrer, manifeste, toutesLesFiches, toutLeCsv, toutTelecharger } from './fichiers';

export function Entete({ titre, children }: { titre: string; children?: ComponentChildren }) {
  return (
    <header class="entete">
      <h1>{titre}</h1>
      {children && <div class="entete-actions">{children}</div>}
    </header>
  );
}

export function Vignette({ id, taille = 'petite' }: { id: number | null; taille?: string }) {
  return (
    <span class={`vignette ${taille}`}>
      {id ? <img src={adresseMedia(id)} alt="" loading="lazy" decoding="async" /> : <Icone nom="sports_esports" taille={20} />}
    </span>
  );
}

const CONSO: [string, string, ((n: number) => string)?][] = [
  ['octets', 'Données sorties ce mois-ci'],
  ['calcul', 'Calcul de la base ce mois-ci', (n) => `${n.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} h`],
  ['demandes', 'Demandes ce mois-ci', nb],
  ['stockage', 'Médias stockés'],
  ['base', 'Taille de la base'],
];

export function Tableau({ sortir }: { sortir: () => void }) {
  const { donnees: d, erreur, recharger } = useApi('tableau');
  if (erreur) return <Panne erreur={erreur} recharger={recharger} />;
  if (!d) return <><Entete titre="Accueil" /><Attente /></>;
  const e = d.etat;
  const max = Math.max(1, ...d.parSysteme.map((s: any) => s.jeux));
  return (
    <>
      <Entete titre="Accueil">
        <BoutonIcone icone="logout" nom="Se déconnecter" class="mobile" onClick={sortir} />
        <Bouton genre="plein" icone="add" href="#/jeux/nouveau">Nouveau jeu</Bouton>
      </Entete>
      {compte.role === 'admin' && !e.ouvert && <p class="alerte" role="alert"><Icone nom="warning" />Plafond du mois atteint : la lecture publique est coupée jusqu’au 1er du mois prochain.</p>}
      {compte.role === 'admin' && !e.ajouts && <p class="alerte" role="alert"><Icone nom="warning" />Plus de place : supprimez des fiches ou des médias, puis videz la corbeille.</p>}
      <div class="tableau">
        <section class="carte heros">
          <a href="#/jeux" class="grand-nombre"><strong>{nb(d.nombres.jeux)}</strong> {d.nombres.jeux > 1 ? 'jeux' : 'jeu'}</a>
          <ul>
            <li><strong>{nb(d.nombres.systemes)}</strong> {d.nombres.systemes > 1 ? 'systèmes' : 'système'}</li>
            <li><strong>{nb(d.nombres.fabricants)}</strong> {d.nombres.fabricants > 1 ? 'fabricants' : 'fabricant'}</li>
            <li><strong>{nb(d.nombres.developpeurs)}</strong> {d.nombres.developpeurs > 1 ? 'développeurs' : 'développeur'}</li>
            <li><strong>{nb(d.nombres.compagnies ?? 0)}</strong> {(d.nombres.compagnies ?? 0) > 1 ? 'compagnies' : 'compagnie'}</li>
            <li><strong>{nb(d.nombres.medias)}</strong> médias</li>
            <li><a href="#/roms"><strong>{nb(d.nombres.roms)}</strong> fichiers de jeu</a></li>
          </ul>
          {d.nombres.jeux > 0 && (
            <div class="manques">
              <a class="puce-lien" href="#/jeux?manque=box-2D">{nb(d.nombres.sans_boite)} sans boîte</a>
              <a class="puce-lien" href="#/jeux?manque=texte">{nb(d.nombres.sans_texte)} sans texte</a>
            </div>
          )}
        </section>
        {compte.role === 'admin' && (
          <section class="carte conso">
            <h2>Consommation</h2>
            {CONSO.map(([c, nom, ecrire]) => (
              <Jauge key={c} nom={nom} valeur={e.usage[c]} plafond={e.plafonds[c]} limite={e.limites[c]} ecrire={ecrire} />
            ))}
            <small>Tout s’arrête à 80 % des limites gratuites. Le temps de calcul est une estimation.</small>
          </section>
        )}
        <section class="carte">
          <h2>Derniers changements</h2>
          {d.recents.length ? (
            <ul class="lignes">
              {d.recents.map((j: any) => (
                <li key={j.id}>
                  <a href={'#/jeux/' + j.id}>
                    <Vignette id={j.boite} />
                    <span class="deux"><strong>{j.titre}</strong><small>{j.systeme_nom} · {quand(j.maj)}</small></span>
                  </a>
                </li>
              ))}
            </ul>
          ) : <p class="doux">Aucune fiche pour l’instant. Celles que ScreenBox valide arriveront ici.</p>}
        </section>
        {d.parSysteme.length > 0 && (
          <section class="carte">
            <h2>Systèmes les plus remplis</h2>
            <ul class="barres">
              {d.parSysteme.map((s: any) => (
                <li key={s.id}>
                  <a href={'#/jeux?systeme=' + s.id}>
                    <span>{s.nom}</span><strong>{nb(s.jeux)}</strong>
                    <i style={{ width: `${(s.jeux / max) * 100}%` }} />
                  </a>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </>
  );
}

// ---------------------------------------------------------------- systèmes

export function Systemes() {
  const { donnees, erreur, recharger } = useApi('systemes');
  const [filtre, filtrer] = useState('');
  const [categorie, poserCat] = useState('');
  const [fabricant, poserFab] = useState('');
  const [alpha, poserAlpha] = useState('');
  const [ouvert, ouvrir] = useState<any>(null);
  const net = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const tous = donnees?.systemes ?? [];
  const cats = [...new Set(tous.map((s: any) => s.categorie).filter(Boolean))] as string[];
  const fabs = (() => {
    const m = new Map<string, { id: string; nom: string; logo?: number | null }>();
    for (const s of tous) {
      if (!s.fabricant) continue;
      const id = String(s.fabricant_id ?? s.fabricant);
      if (!m.has(id)) m.set(id, { id, nom: s.fabricant, logo: s.logo });
    }
    return [...m.values()].sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
  })();
  const base = tous.filter((s: any) =>
    net([s.id, s.nom, s.fabricant, ...s.alias, ...Object.values(s.lanceurs ?? {}).flat()].join(' ')).includes(net(filtre.trim()))
    && (!categorie || s.categorie === categorie)
    && (!fabricant || String(s.fabricant_id ?? s.fabricant) === fabricant),
  );
  const lettres = comptesLettres(base.map((s: any) => s.nom));
  const liste = base.filter((s: any) => !alpha || lettreDe(s.nom) === alpha);
  return (
    <>
      <Entete titre="Systèmes">
        {compte.role === 'admin' && (
          <Bouton genre="plein" icone="add" onClick={() => ouvrir({ nouveau: true, id: '', nom: '', fabricant: '', categorie: 'console', annee: '', ordre: 1000, alias: [] })}>
            Nouveau
          </Bouton>
        )}
      </Entete>
      <div class="outils"><Recherche valeur={filtre} changer={filtrer} nom="Chercher un système" /></div>
      {donnees && (
        <Prefitres
          categories={cats} fabricants={fabs} categorie={categorie} fabricant={fabricant}
          changer={(c) => {
            if (c.categorie !== undefined) poserCat(c.categorie);
            if (c.fabricant !== undefined) poserFab(c.fabricant);
          }}
        />
      )}
      <Alphas valeur={alpha} changer={poserAlpha} lettres={donnees ? lettres : undefined} />
      {erreur ? <Panne erreur={erreur} recharger={recharger} /> : !donnees ? <Attente /> : !liste.length ? (
        <Vide icone="devices" titre="Aucun système trouvé" />
      ) : (
        <>
          <p class="compte" role="status">{pluriel(liste.length, 'système')}</p>
          <ul class="grille-nav">
            {liste.map((s: any) => (
              <li key={s.id}>
                <a href={'#/systemes/' + s.id}>
                  {logoSysteme(s) ? <img src={logoSysteme(s)!} alt="" /> : null}
                  <strong>{s.nom}</strong>
                  <small>{[s.fabricant, s.annee].filter(Boolean).join(' · ') || s.categorie}</small>
                  <span class={s.jeux ? 'badge plein' : 'badge'}>{s.jeux ? pluriel(s.jeux, 'jeu', 'jeux') : 'vide'}</span>
                </a>
              </li>
            ))}
          </ul>
          <Alphas bas valeur={alpha} changer={poserAlpha} lettres={lettres} />
        </>
      )}
      {compte.role === 'admin' && ouvert && <EditerSysteme s={ouvert} fermer={(change) => (ouvrir(null), change && recharger())} />}
    </>
  );
}

const GENRES = [
  ['toutes', 'Toutes', 'compagnies', 'compagnie', 'compagnies'],
  ['fabricants', 'Fabricants', 'systemes', 'système', 'systèmes'],
  ['developpeurs', 'Développeurs', 'jeux', 'jeu', 'jeux'],
  ['editeurs', 'Éditeurs', 'jeux', 'jeu', 'jeux'],
] as const;

const changerListe = (base: string, p: URLSearchParams, c: Record<string, string>) => {
  const q = new URLSearchParams(p);
  if (!('page' in c)) q.delete('page');
  for (const [k, v] of Object.entries(c)) v ? q.set(k, v) : q.delete(k);
  location.replace('#/' + base + (q.size ? '?' + q : ''));
};

export function Societes({ p }: { p: URLSearchParams }) {
  const genre = (GENRES.find((g) => g[0] === p.get('genre')) ?? GENRES[0])[0];
  const meta = GENRES.find((g) => g[0] === genre)!;
  const toutes = genre === 'toutes';
  const [texte, saisir] = useState(p.get('recherche') ?? '');
  useEffect(() => {
    if (texte === (p.get('recherche') ?? '')) return;
    const t = setTimeout(() => changerListe('compagnies', p, { recherche: texte }), 300);
    return () => clearTimeout(t);
  }, [texte, p]);
  const q = new URLSearchParams({
    recherche: p.get('recherche') ?? '', alpha: p.get('alpha') ?? '', page: p.get('page') ?? '1',
  });
  const { donnees, erreur, recharger } = useApi(toutes ? 'compagnies?' + q : genre);
  const [ouvert, ouvrir] = useState<any>(null);
  const net = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const liste = toutes
    ? (donnees?.compagnies ?? [])
    : (donnees?.[genre] ?? []).filter((s: any) => net([s.nom, s.pays, s.site].join(' ')).includes(net(texte.trim())));
  const cible = toutes ? 'compagnies' : genre;
  return (
    <>
      <Entete titre="Compagnies">
        {compte.role === 'admin' && <Bouton genre="plein" icone="add" onClick={() => ouvrir({ nouveau: true, nom: '', pays: '', annee: '', site: '', notes: '' })}>Nouveau</Bouton>}
      </Entete>
      <div class="outils">
        <Choix nom="Liste" valeur={genre} changer={(v) => { location.hash = '#/compagnies?genre=' + v; }} options={GENRES.map((g) => [g[0], g[1]])} />
        <Recherche valeur={texte} changer={saisir} nom="Chercher une compagnie" />
      </div>
      {toutes && <Alphas valeur={p.get('alpha') ?? ''} changer={(alpha) => changerListe('compagnies', p, { alpha, genre: 'toutes' })} lettres={donnees?.lettres} />}
      {erreur ? <Panne erreur={erreur} recharger={recharger} /> : !donnees ? <Attente /> : !liste.length ? (
        <Vide icone="groups" titre="Aucune compagnie" />
      ) : (
        <>
          <p class="compte" role="status">{pluriel(toutes ? donnees.total : liste.length, meta[1] === 'Toutes' ? 'compagnie' : meta[1].slice(0, -1).toLowerCase(), meta[1] === 'Toutes' ? 'compagnies' : meta[1].toLowerCase())}</p>
          <ul class="grille-systemes">
            {liste.map((s: any) => (
              <li key={s.id}>
                <a class="fiche-societe" href={`#/compagnies/${cible}/${s.id}`}>
                  {(s.logo_id || s.logo) ? <img src={adresseMediaSociete(s.logo_id ?? s.logo)} alt="" /> : null}
                  <strong>{s.nom}</strong>
                  <small>{[s.ss_nom && s.ss_nom !== s.nom ? s.ss_nom : '', s.pays, s.annee].filter(Boolean).join(' · ') || '—'}</small>
                  <span class={(s.nombre || s.jeux_edites || s.jeux_developpes) ? 'badge plein' : 'badge'}>
                    {toutes
                      ? [s.jeux_edites != null ? pluriel(s.jeux_edites, 'édité', 'édités') : '', s.jeux_developpes != null ? pluriel(s.jeux_developpes, 'développé', 'développés') : ''].filter(Boolean).join(' · ') || '—'
                      : s.nombre ? pluriel(s.nombre, meta[3], meta[4]) : 'aucun lien'}
                  </span>
                </a>
              </li>
            ))}
          </ul>
          {toutes && donnees.pages > 1 && (
            <nav class="pages" aria-label="Pages">
              <BoutonIcone icone="chevron_left" nom="Page précédente" disabled={donnees.page <= 1} onClick={() => (changerListe('compagnies', p, { page: String(donnees.page - 1), genre: 'toutes' }), scrollTo(0, 0))} />
              <span>Page {nb(donnees.page)} sur {nb(donnees.pages)}</span>
              <BoutonIcone icone="chevron_right" nom="Page suivante" disabled={donnees.page >= donnees.pages} onClick={() => (changerListe('compagnies', p, { page: String(donnees.page + 1), genre: 'toutes' }), scrollTo(0, 0))} />
            </nav>
          )}
          {toutes && <Alphas bas valeur={p.get('alpha') ?? ''} changer={(alpha) => changerListe('compagnies', p, { alpha, genre: 'toutes' })} lettres={donnees.lettres} />}
        </>
      )}
      {compte.role === 'admin' && ouvert && <EditerSociete genre={cible} s={ouvert} fermer={(change) => (ouvrir(null), change && recharger())} />}
    </>
  );
}

export function FicheSociete({ genre, sid }: { genre: string; sid: string }) {
  const meta = GENRES.find((g) => g[0] === genre || g[2] === genre);
  const id = /^\d{1,9}$/.test(sid) ? sid : '';
  const { donnees, erreur, recharger } = useApi(meta && id ? `${meta[2] === 'compagnies' || genre === 'compagnies' || genre === 'toutes' ? 'compagnies' : genre}/${id}` : null);
  const [ouvert, ouvrir] = useState(false);
  const liste = genre === 'toutes' || genre === 'compagnies' ? 'compagnies' : genre;
  if (!meta || !id) return <Vide icone="groups" titre="Compagnie inconnue"><Bouton genre="plein" href="#/compagnies">Retour</Bouton></Vide>;
  if (erreur) return <Panne erreur={erreur} recharger={recharger} />;
  if (!donnees) return <><Entete titre="Compagnie" /><Attente /></>;
  const f = donnees.fiche;
  const logo = (f.medias ?? []).find((m: any) => m.type === 'logo') ?? (f.medias ?? [])[0];
  const mono = (f.medias ?? []).find((m: any) => m.type === 'logo-mono');
  return (
    <>
      <Entete titre={f.nom}>
        <Bouton href={`#/compagnies?genre=${liste === 'compagnies' ? 'toutes' : liste}`}>Retour</Bouton>
        {compte.role === 'admin' && <Bouton genre="plein" icone="edit" onClick={() => ouvrir(true)}>Modifier</Bouton>}
      </Entete>
      <div class="fiche societe-fiche">
        <section class="carte">
          <div class="societe-tete">
            {logo && <img class="societe-logo" src={adresseMediaSociete(logo.id)} alt="" />}
            {mono && <img class="societe-logo mono" src={adresseMediaSociete(mono.id)} alt="" />}
            <div>
              <p class="doux">{meta[1] === 'Toutes' ? 'Compagnie' : meta[1].slice(0, -1)}</p>
              {f.ss_nom && f.ss_nom !== f.nom && <p>{f.ss_nom}</p>}
              <p>{[f.pays, f.annee, f.site].filter(Boolean).join(' · ') || 'Pays, année et site non renseignés.'}</p>
              {f.site && /^https:\/\//i.test(f.site) && <p><a href={f.site} rel="noreferrer noopener" target="_blank">{f.site}</a></p>}
            </div>
          </div>
          <ul class="societe-chiffres">
            <li><strong>{f.jeux_edites ?? '—'}</strong> jeux édités</li>
            <li><strong>{f.jeux_developpes ?? '—'}</strong> jeux développés</li>
            <li><strong>{f.hacks ?? '—'}</strong> hacks</li>
            <li><strong>{nb(donnees.systemes.length)}</strong> {donnees.systemes.length > 1 ? 'systèmes' : 'système'} ici</li>
            <li><strong>{nb(donnees.jeux.length)}</strong> {donnees.jeux.length > 1 ? 'jeux' : 'jeu'} ici</li>
          </ul>
          {f.notes && <p class="notes">{f.notes}</p>}
        </section>
        <section class="carte">
          <h2>Systèmes</h2>
          {donnees.systemes.length ? (
            <ul class="lignes">
              {donnees.systemes.map((s: any) => (
                <li key={s.id}>
                  <a href="#/systemes">
                    <span class="deux"><strong>{s.nom}</strong><small>{[s.categorie, s.annee, s.jeux ? pluriel(s.jeux, 'jeu', 'jeux') : ''].filter(Boolean).join(' · ')}</small></span>
                  </a>
                </li>
              ))}
            </ul>
          ) : <p class="doux">Aucun système relié dans cette base.</p>}
        </section>
        <section class="carte">
          <h2>Jeux</h2>
          {donnees.jeux.length ? (
            <ul class="lignes">
              {donnees.jeux.map((j: any) => (
                <li key={j.id}>
                  <a href={'#/jeux/' + j.id}>
                    <span class="deux"><strong>{j.titre}</strong><small>{[j.systeme_nom, j.annee].filter(Boolean).join(' · ')}</small></span>
                  </a>
                </li>
              ))}
            </ul>
          ) : <p class="doux">Aucun jeu relié dans cette base.</p>}
        </section>
      </div>
      {compte.role === 'admin' && ouvert && <EditerSociete genre={liste} s={f} fermer={(change) => (ouvrir(false), change && recharger())} />}
    </>
  );
}

function EditerSociete({ genre, s, fermer }: { genre: string; s: any; fermer: (change: boolean) => void }) {
  const [f, poser] = useState({ ...s, annee: String(s.annee ?? '') });
  const [occupe, attendre] = useState(false);
  const champ = (c: string) => ({ valeur: f[c] ?? '', changer: (v: string) => poser({ ...f, [c]: v }) });
  return (
    <Dialogue titre={s.nouveau ? 'Nouvelle fiche' : s.nom} fermer={() => fermer(false)}>
      <form class="formulaire" onSubmit={async (e) => {
        e.preventDefault();
        attendre(true);
        try {
          const corps = { nom: f.nom, pays: f.pays, annee: f.annee, site: f.site, notes: f.notes };
          await api(s.nouveau ? 'POST' : 'PUT', s.nouveau ? genre : `${genre}/${s.id}`, corps);
          annoncer('Fiche enregistrée.');
          fermer(true);
        } catch (x) {
          signaler(x);
          attendre(false);
        }
      }}>
        <Champ nom="Nom" {...champ('nom')} required />
        <div class="duo">
          <Champ nom="Pays" {...champ('pays')} />
          <Champ nom="Année" {...champ('annee')} inputMode="numeric" />
        </div>
        <Champ nom="Site" {...champ('site')} />
        <Zone nom="Notes" {...champ('notes')} />
        <div class="actions">
          {!s.nouveau && (
            <Bouton genre="danger" icone="delete" class="gauche" onClick={async () => {
              if (await confirmerSuppression(s.nom, 'Les jeux et systèmes gardent le nom, sans lien.'))
                api('DELETE', `${genre}/${s.id}`).then(() => {
                  annoncer('Fiche supprimée.');
                  fermer(false);
                  location.hash = '#/compagnies?genre=' + (genre === 'compagnies' ? 'toutes' : genre);
                }, signaler);
            }}>Supprimer</Bouton>
          )}
          <Bouton genre="texte" onClick={() => fermer(false)}>Annuler</Bouton>
          <Bouton type="submit" genre="plein" occupe={occupe}>Enregistrer</Bouton>
        </div>
      </form>
    </Dialogue>
  );
}

export function Roms({ p }: { p: URLSearchParams }) {
  const [texte, saisir] = useState(p.get('recherche') ?? '');
  const [depot, ouvrirDepot] = useState(false);
  useEffect(() => {
    if (texte === (p.get('recherche') ?? '')) return;
    const t = setTimeout(() => changerListe('roms', p, { recherche: texte }), 300);
    return () => clearTimeout(t);
  }, [texte, p]);
  const q = new URLSearchParams({
    recherche: p.get('recherche') ?? '', systeme: p.get('systeme') ?? '', alpha: p.get('alpha') ?? '', page: p.get('page') ?? '1',
    dump: p.get('dump') ?? '', langue: p.get('langue') ?? '',
  });
  const { donnees: d, erreur, charge, recharger } = useApi('roms?' + q);
  const { donnees: s } = useApi('systemes');
  const systemes: [string, string][] = [['', 'Tous les systèmes'], ...(s?.systemes ?? []).map((x: any) => [x.id, x.nom] as [string, string])];
  const cats = [...new Set((s?.systemes ?? []).map((x: any) => x.categorie).filter(Boolean))] as string[];
  const fabs = (() => {
    const m = new Map<string, { id: string; nom: string; logo?: number | null }>();
    for (const x of s?.systemes ?? []) {
      if (!x.fabricant) continue;
      const id = String(x.fabricant_id ?? x.fabricant);
      if (!m.has(id)) m.set(id, { id, nom: x.fabricant, logo: x.logo });
    }
    return [...m.values()].sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
  })();
  const visibles = (s?.systemes ?? []).filter((x: any) =>
    (!p.get('categorie') || x.categorie === p.get('categorie'))
    && (!p.get('fabricant') || String(x.fabricant_id ?? x.fabricant) === p.get('fabricant')),
  );
  const roms: any[] = d?.roms ?? [];
  return (
    <>
      <Entete titre="ROMs">
        {compte.role === 'admin' && <Bouton genre="plein" icone="folder_zip" onClick={() => ouvrirDepot(true)}>Ajouter depuis des fichiers</Bouton>}
      </Entete>
      {s && (
        <>
          <Prefitres
            categories={cats} fabricants={fabs}
            categorie={p.get('categorie') ?? ''} fabricant={p.get('fabricant') ?? ''}
            changer={(c) => changerListe('roms', p, { categorie: c.categorie ?? p.get('categorie') ?? '', fabricant: c.fabricant ?? p.get('fabricant') ?? '', systeme: '' })}
          />
          <GrilleSystemes systemes={visibles} valeur={p.get('systeme') ?? ''} changer={(systeme) => changerListe('roms', p, { systeme })} tous="Tous les systèmes" />
        </>
      )}
      <FiltresDump dump={p.get('dump') ?? ''} langue={p.get('langue') ?? ''} changer={(c) => changerListe('roms', p, { dump: c.dump ?? p.get('dump') ?? '', langue: c.langue ?? p.get('langue') ?? '' })} />
      <div class="outils">
        <Recherche valeur={texte} changer={saisir} nom="Chercher un fichier, un jeu ou une empreinte" />
      </div>
      <Alphas valeur={p.get('alpha') ?? ''} changer={(alpha) => changerListe('roms', p, { alpha })} lettres={d?.lettres} />
      {erreur ? <Panne erreur={erreur} recharger={recharger} /> : !d ? <Attente lignes={8} /> : !roms.length ? (
        <Vide icone="folder_zip" titre="Aucun fichier de jeu">
          <p>Déposez un ZIP ou un dossier : seules les empreintes sont enregistrées. Aucun fichier ROM n’est hébergé ici.</p>
        </Vide>
      ) : (
        <>
          <p class="compte" role="status">{pluriel(d.total, 'fichier', 'fichiers')}</p>
          <ul class={`liste ${charge ? 'charge' : ''}`}>
            {roms.map((r) => (
              <li key={r.id}>
                <a href={'#/jeux/' + r.jeu_id}>
                  <span class="vignette"><Icone nom="folder_zip" taille={20} /></span>
                  <span class="deux">
                    <strong>{r.nom}</strong>
                    <small>{[r.titre, r.systeme_nom, r.dump && r.dump !== 'inconnu' ? r.dump : '', (r.langues ?? []).join(', '), r.taille != null ? octets(r.taille) : ''].filter(Boolean).join(' · ')}</small>
                    <span class="hash">{[r.crc && `CRC ${r.crc}`, r.md5 && `MD5 ${r.md5}`, r.sha1 && `SHA-1 ${r.sha1}`].filter(Boolean).join(' · ') || 'Empreinte absente'}</span>
                  </span>
                </a>
              </li>
            ))}
          </ul>
          {d.pages > 1 && (
            <nav class="pages" aria-label="Pages">
              <BoutonIcone icone="chevron_left" nom="Page précédente" disabled={d.page <= 1} onClick={() => (changerListe('roms', p, { page: String(d.page - 1) }), scrollTo(0, 0))} />
              <span>Page {nb(d.page)} sur {nb(d.pages)}</span>
              <BoutonIcone icone="chevron_right" nom="Page suivante" disabled={d.page >= d.pages} onClick={() => (changerListe('roms', p, { page: String(d.page + 1) }), scrollTo(0, 0))} />
            </nav>
          )}
          <Alphas bas valeur={p.get('alpha') ?? ''} changer={(alpha) => changerListe('roms', p, { alpha })} lettres={d.lettres} />
        </>
      )}
      {compte.role === 'admin' && depot && <ImportRoms systeme={p.get('systeme') ?? ''} systemes={systemes} fermer={() => ouvrirDepot(false)} fini={recharger} />}
    </>
  );
}

export function Recherche({ valeur, changer, nom }: { valeur: string; changer: (v: string) => void; nom: string }) {
  return (
    <div class="recherche">
      <Champ nom={nom} valeur={valeur} changer={changer} type="search" />
    </div>
  );
}

// ---------------------------------------------------------------- journal

const ACTIONS: Record<string, [string, string]> = {
  creer: ['add', 'Création'], modifier: ['edit', 'Modification'], supprimer: ['delete', 'Suppression'], annuler: ['undo', 'Retour en arrière'],
};
const CHAMPS: Record<string, string> = {
  sorties: 'régions', textes: 'textes', roms: 'fichiers', medias: 'médias', annee: 'année', developpeur: 'développeur', editeur: 'éditeur', systeme: 'système',
};

export function Journal() {
  const { donnees, erreur, recharger } = useApi('journal');
  const [suite, poserSuite] = useState<any[]>([]);
  const [suivant, poserSuivant] = useState<number | null>(null);
  useEffect(() => {
    poserSuite([]);
    poserSuivant(donnees?.suivant ?? null);
  }, [donnees]);
  const annuler = async (l: any) => {
    const oui = await confirmer({
      titre: 'Revenir en arrière ?', action: 'Revenir en arrière',
      texte: `L’état d’avant sera remis pour ${pluriel(l.nombre, 'élément')}. Ce retour pourra lui aussi être annulé.`,
    });
    if (!oui) return;
    try {
      await api('POST', 'journal/annuler', { lot: l.lot });
      annoncer('État précédent remis.');
      recharger();
    } catch (e) {
      signaler(e);
    }
  };
  if (erreur) return <Panne erreur={erreur} recharger={recharger} />;
  const lots = [...(donnees?.lots ?? []), ...suite];
  return (
    <>
      <Entete titre="Journal" />
      {!donnees ? <Attente /> : !lots.length ? <Vide icone="history" titre="Aucun changement" /> : (
        <ol class="journal">
          {lots.map((l) => {
            const [icone, nom] = ACTIONS[l.action] ?? ['edit', l.action];
            const lien = l.nombre === 1 && l.cible === 'jeu' && l.action !== 'supprimer' ? '#/jeux/' + l.cible_id : null;
            const titre = l.titres.join(', ') + (l.nombre > l.titres.length ? `… (${nb(l.nombre)})` : '');
            return (
              <li key={l.lot} class={`${l.action} ${l.annule ? 'annule' : ''}`}>
                <span class="pastille"><Icone nom={icone} /></span>
                <span class="deux">
                  <strong>{lien ? <a href={lien}>{titre}</a> : titre}</strong>
                  <small>
                    {nom}{l.action === 'modifier' && l.resume ? ` : ${l.resume.split(', ').map((c: string) => CHAMPS[c] ?? c).join(', ')}` : ''}
                    {' · '}{l.auteur === 'screenbox' ? 'ScreenBox' : 'vous'} · {quand(l.date)}{l.annule ? ' · annulé' : ''}
                  </small>
                </span>
                {!l.annule && <BoutonIcone icone="undo" nom={`Annuler : ${nom}, ${titre}`} onClick={() => annuler(l)} />}
              </li>
            );
          })}
        </ol>
      )}
      {suivant && (
        <Bouton class="centre" onClick={() => api('GET', 'journal?avant=' + suivant).then((d) => (poserSuite([...suite, ...d.lots]), poserSuivant(d.suivant)), signaler)}>
          Voir plus
        </Bouton>
      )}
    </>
  );
}

// ---------------------------------------------------------------- données

export function Donnees() {
  const [occupe, attendre] = useState('');
  const [avance, avancer] = useState<Avance | null>(null);
  const arret = useRef<AbortController | null>(null);
  const fichier = useRef<HTMLInputElement>(null);
  const { donnees: t, recharger } = useApi('tableau');

  const faire = async (nom: string, f: () => Promise<unknown>) => {
    attendre(nom);
    try {
      await f();
    } catch (e) {
      if ((e as Error).name !== 'AbortError') signaler(e);
    }
    attendre('');
    avancer(null);
  };
  const tout = () =>
    faire('tout', async () => {
      // Le choix du dossier doit suivre le clic sans attendre.
      const dossier = window.showDirectoryPicker && !window.ScreenBoxAndroid ? await window.showDirectoryPicker({ mode: 'readwrite', id: 'screenbox-db' }) : null;
      const m = await manifeste();
      const oui = await confirmer({
        titre: 'Tout télécharger ?', action: 'Télécharger',
        texte: `Toutes les fiches et ${pluriel(m.medias.length, 'média')}, soit ${octets(m.octets)}. ${dossier ? 'Les médias déjà présents dans le dossier sont gardés.' : 'Le tout arrive en archives ZIP de 200 Mo au plus.'}`,
      });
      if (!oui) return;
      arret.current = new AbortController();
      await toutTelecharger(m.medias, dossier, avancer, arret.current.signal);
      annoncer(arret.current.signal.aborted ? 'Téléchargement arrêté.' : 'Tout est téléchargé.');
    });
  const importer = (f: File) =>
    faire('import', async () => {
      let j: any;
      try {
        j = JSON.parse(await f.text());
      } catch {
        throw new Error('Ce fichier n’est pas un export de ScreenBox DB.');
      }
      if (j?.format !== 'screenbox-db/1') throw new Error('Ce fichier n’est pas un export de ScreenBox DB.');
      const oui = await confirmer({
        titre: 'Importer ces données ?', action: 'Importer',
        texte: `${pluriel(j.systemes?.length ?? 0, 'système')} et ${pluriel(j.fiches?.length ?? 0, 'fiche')}. Les fiches déjà connues sont mises à jour.`,
      });
      if (!oui) return;
      const lot = crypto.randomUUID();
      const bilan = { crees: 0, modifies: 0, inchanges: 0, erreurs: [] as string[], medias: 0 };
      const envoyer = async (corps: object) => {
        const r = await api('POST', 'import', { lot, ...corps });
        for (const c of ['crees', 'modifies', 'inchanges'] as const) bilan[c] += r[c];
        bilan.erreurs.push(...r.erreurs);
        bilan.medias += r.medias.length;
      };
      await envoyer({ systemes: j.systemes ?? [] });
      const fiches: object[] = j.fiches ?? [];
      for (let i = 0; i < fiches.length; ) {
        const paquet: object[] = [];
        for (let poids = 0; i < fiches.length && paquet.length < 50; i++) {
          poids += JSON.stringify(fiches[i]).length * 2;
          if (poids > 3e6 && paquet.length) break;
          paquet.push(fiches[i]!);
        }
        await envoyer({ fiches: paquet });
        avancer({ fait: i, total: fiches.length, texte: `${nb(i)} sur ${pluriel(fiches.length, 'fiche')}` });
      }
      recharger();
      await confirmer({
        titre: 'Import terminé', action: 'Fermer',
        texte: (
          <>
            <p>{pluriel(bilan.crees, 'fiche créée', 'fiches créées')}, {pluriel(bilan.modifies, 'modifiée')}, {pluriel(bilan.inchanges, 'inchangée')}.</p>
            {bilan.medias > 0 && <p>{pluriel(bilan.medias, 'média manque', 'médias manquent')} : relancez « npm run restaurer » sur le PC pour les renvoyer.</p>}
            {bilan.erreurs.length > 0 && <ul>{bilan.erreurs.slice(0, 20).map((e) => <li key={e}>{e}</li>)}</ul>}
          </>
        ),
      });
    });

  return (
    <>
      <Entete titre="Données" />
      {avance && (
        <section class="carte avance" role="status">
          <progress value={avance.fait} max={avance.total || 1} aria-label="Avancement" />
          <span>{avance.texte}</span>
          {occupe === 'tout' && <Bouton genre="texte" onClick={() => arret.current?.abort()}>Arrêter</Bouton>}
        </section>
      )}
      <div class="tableau donnees">
        <section class="carte heros">
          <h2>Tout télécharger</h2>
          <p>Fiches et médias, pour garder une copie complète chez vous.</p>
          <Bouton genre="plein" icone="cloud_download" class="grand" occupe={occupe === 'tout'} disabled={!!occupe} onClick={tout}>Tout télécharger</Bouton>
        </section>
        <section class="carte">
          <h2>Fiches seules</h2>
          <p>Le JSON se réimporte ici. Le CSV s’ouvre dans un tableur.</p>
          <div class="rangee">
            <Bouton icone="download" occupe={occupe === 'json'} disabled={!!occupe} onClick={() => faire('json', async () => enregistrer(await toutesLesFiches(() => undefined), `screenbox-db-${dateFichier()}.json`))}>JSON</Bouton>
            <Bouton icone="download" occupe={occupe === 'csv'} disabled={!!occupe} onClick={() => faire('csv', async () => enregistrer(await toutLeCsv(), `screenbox-db-${dateFichier()}.csv`))}>CSV</Bouton>
            <Bouton icone="upload" occupe={occupe === 'import'} disabled={!!occupe} onClick={() => fichier.current?.click()}>Importer</Bouton>
            <input ref={fichier} type="file" accept=".json,application/json" hidden onChange={(e) => {
              const f = e.currentTarget.files?.[0];
              e.currentTarget.value = '';
              if (f) void importer(f);
            }} />
          </div>
        </section>
        <section class="carte">
          <h2>Corbeille</h2>
          <p>{t ? (t.etat.usage.corbeille ? `${octets(t.etat.usage.corbeille)} de médias sans fiche, effacés après 30 jours.` : 'Aucun média à effacer.') : 'Lecture…'}</p>
          <Bouton icone="restore_from_trash" disabled={!t?.etat.usage.corbeille || !!occupe} occupe={occupe === 'corbeille'} onClick={async () => {
            if (await confirmerSuppression('le contenu de la corbeille', 'Ces médias ne pourront plus être rétablis depuis le journal.', { action: 'Vider' }))
              await faire('corbeille', async () => {
                const r = await api('POST', 'corbeille/vider', {});
                annoncer(`${octets(r.octets)} libérés.`);
                recharger();
              });
          }}>Vider la corbeille</Bouton>
        </section>
        <section class="carte sensible">
          <h2>Tout supprimer</h2>
          <p>Retire toutes les fiches de jeux. Les systèmes restent, et le journal permet de revenir en arrière.</p>
          <Bouton genre="danger" icone="delete" disabled={!t?.nombres.jeux || !!occupe} onClick={async () => {
            if (await confirmerSuppression('toutes les fiches', `${pluriel(t.nombres.jeux, 'jeu', 'jeux')} et leurs médias. Téléchargez d’abord une copie.`, { action: 'Tout supprimer', mot: 'TOUT SUPPRIMER' }))
              await faire('raz', async () => {
                const r = await api('POST', 'jeux/supprimer', { tout: true, confirmation: 'TOUT SUPPRIMER' });
                annoncer(`${pluriel(r.supprimes, 'jeu supprimé', 'jeux supprimés')}.`);
                recharger();
              });
          }}>Tout supprimer</Bouton>
        </section>
      </div>
    </>
  );
}

export function Genres({ p }: { p: URLSearchParams }) {
  const { donnees, erreur, recharger } = useApi('genres');
  const choisi = p.get('genre') ?? '';
  if (erreur) return <Panne erreur={erreur} recharger={recharger} />;
  if (!donnees) return <><Entete titre="Genres" /><Attente /></>;
  const genres: { nom: string; jeux: number }[] = donnees.genres ?? [];
  return (
    <>
      <Entete titre="Genres" />
      {!genres.length ? <Vide icone="category" titre="Aucun genre pour l’instant" /> : (
        <ul class="grille-systemes">
          {genres.map((g) => (
            <li key={g.nom}>
              <a class={`fiche-societe ${choisi === g.nom ? 'choisi' : ''}`} href={`#/jeux?genre=${encodeURIComponent(g.nom)}`}>
                <strong>{g.nom}</strong>
                <span class="badge plein">{pluriel(g.jeux, 'jeu', 'jeux')}</span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
