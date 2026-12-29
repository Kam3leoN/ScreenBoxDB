// Accueil, systèmes, journal et données.
import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { adresseMedia, api, nb, octets, pluriel, quand, useApi } from './api';
import { annoncer, Attente, Bouton, BoutonIcone, Champ, confirmer, Dialogue, Icone, Jauge, Panne, signaler, Vide, Zone } from './composants';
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
        <a class="bouton plein" href="#/jeux/nouveau"><Icone nom="add" taille={20} />Nouveau jeu</a>
      </Entete>
      {!e.ouvert && <p class="alerte" role="alert"><Icone nom="warning" />Plafond du mois atteint : la lecture publique est coupée jusqu’au 1er du mois prochain.</p>}
      {!e.ajouts && <p class="alerte" role="alert"><Icone nom="warning" />Plus de place : supprimez des fiches ou des médias, puis videz la corbeille.</p>}
      <div class="tableau">
        <section class="carte heros">
          <a href="#/jeux" class="grand-nombre"><strong>{nb(d.nombres.jeux)}</strong> {d.nombres.jeux > 1 ? 'jeux' : 'jeu'}</a>
          <ul>
            <li><strong>{nb(d.nombres.systemes)}</strong> systèmes</li>
            <li><strong>{nb(d.nombres.medias)}</strong> médias</li>
            <li><strong>{nb(d.nombres.roms)}</strong> fichiers de jeu</li>
          </ul>
          {d.nombres.jeux > 0 && (
            <div class="manques">
              <a class="puce-lien" href="#/jeux?manque=box-2D">{nb(d.nombres.sans_boite)} sans boîte</a>
              <a class="puce-lien" href="#/jeux?manque=texte">{nb(d.nombres.sans_texte)} sans texte</a>
            </div>
          )}
        </section>
        <section class="carte conso">
          <h2>Consommation</h2>
          {CONSO.map(([c, nom, ecrire]) => (
            <Jauge key={c} nom={nom} valeur={e.usage[c]} plafond={e.plafonds[c]} limite={e.limites[c]} ecrire={ecrire} />
          ))}
          <small>Tout s’arrête à 80 % des limites gratuites. Le temps de calcul est une estimation.</small>
        </section>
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
  const [ouvert, ouvrir] = useState<any>(null);
  const net = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const liste = (donnees?.systemes ?? []).filter((s: any) =>
    net([s.id, s.nom, s.fabricant, ...s.alias].join(' ')).includes(net(filtre.trim())),
  );
  return (
    <>
      <Entete titre="Systèmes">
        <Bouton genre="plein" icone="add" onClick={() => ouvrir({ nouveau: true, id: '', nom: '', fabricant: '', categorie: 'console', annee: '', ordre: 1000, alias: [] })}>
          Nouveau
        </Bouton>
      </Entete>
      <div class="outils"><Recherche valeur={filtre} changer={filtrer} nom="Chercher un système" /></div>
      {erreur ? <Panne erreur={erreur} recharger={recharger} /> : !donnees ? <Attente /> : !liste.length ? (
        <Vide icone="devices" titre="Aucun système trouvé" />
      ) : (
        <>
          <p class="compte" role="status">{pluriel(liste.length, 'système')}</p>
          <ul class="grille-systemes">
            {liste.map((s: any) => (
              <li key={s.id}>
                <button type="button" onClick={() => ouvrir(s)}>
                  <strong>{s.nom}</strong>
                  <small>{[s.fabricant, s.annee].filter(Boolean).join(' · ') || s.categorie}</small>
                  <span class={s.jeux ? 'badge plein' : 'badge'}>{s.jeux ? pluriel(s.jeux, 'jeu', 'jeux') : 'vide'}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {ouvert && <EditerSysteme s={ouvert} fermer={(change) => (ouvrir(null), change && recharger())} />}
    </>
  );
}

function EditerSysteme({ s, fermer }: { s: any; fermer: (change: boolean) => void }) {
  const [f, poser] = useState({ ...s, annee: String(s.annee ?? ''), ordre: String(s.ordre), alias: s.alias.join('\n') });
  const [occupe, attendre] = useState(false);
  const champ = (c: string) => ({ valeur: f[c], changer: (v: string) => poser({ ...f, [c]: v }) });
  return (
    <Dialogue titre={s.nouveau ? 'Nouveau système' : s.nom} fermer={() => fermer(false)}>
      <form
        class="formulaire"
        onSubmit={async (e) => {
          e.preventDefault();
          attendre(true);
          try {
            const { nouveau, jeux, ...corps } = { ...f, alias: f.alias.split('\n').map((a: string) => a.trim()).filter(Boolean) };
            await api(s.nouveau ? 'POST' : 'PUT', s.nouveau ? 'systemes' : `systemes/${s.id}`, corps);
            annoncer('Système enregistré.');
            fermer(true);
          } catch (x) {
            signaler(x);
            attendre(false);
          }
        }}
      >
        <Champ nom="Identifiant" {...champ('id')} disabled={!s.nouveau} required pattern="[a-z0-9][a-z0-9\-]*" autocapitalize="none" spellcheck={false}
          aide={s.nouveau ? 'Le même que dans ScreenBox : minuscules, chiffres et tirets.' : undefined} />
        <Champ nom="Nom" {...champ('nom')} required />
        <Champ nom="Fabricant" {...champ('fabricant')} />
        <div class="duo">
          <Champ nom="Catégorie" {...champ('categorie')} />
          <Champ nom="Année" {...champ('annee')} inputMode="numeric" />
          <Champ nom="Ordre" {...champ('ordre')} inputMode="numeric" />
        </div>
        <Zone nom="Autres noms, un par ligne" {...champ('alias')} />
        <div class="actions">
          {!s.nouveau && (
            <Bouton genre="danger" icone="delete" class="gauche" onClick={async () => {
              const oui = await confirmer({
                titre: `Supprimer ${s.nom} ?`, danger: true, action: 'Supprimer', mot: s.jeux ? 'SUPPRIMER' : undefined,
                texte: s.jeux ? `Ses ${pluriel(s.jeux, 'jeu', 'jeux')} partiront aussi. Le journal permet de revenir en arrière.` : 'Le journal permet de revenir en arrière.',
              });
              if (oui) api('DELETE', `systemes/${s.id}`).then(() => (annoncer('Système supprimé.'), fermer(true)), signaler);
            }}>Supprimer</Bouton>
          )}
          <Bouton genre="texte" onClick={() => fermer(false)}>Annuler</Bouton>
          <Bouton type="submit" genre="plein" occupe={occupe}>Enregistrer</Bouton>
        </div>
      </form>
    </Dialogue>
  );
}

export function Recherche({ valeur, changer, nom }: { valeur: string; changer: (v: string) => void; nom: string }) {
  return (
    <div class="recherche">
      <Icone nom="search" />
      <input type="search" value={valeur} placeholder={nom} aria-label={nom} onInput={(e) => changer(e.currentTarget.value)} enterkeyhint="search" />
      {valeur && <BoutonIcone icone="close" nom="Effacer la recherche" onClick={() => changer('')} />}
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
            if (await confirmer({ titre: 'Vider la corbeille ?', danger: true, action: 'Vider', texte: 'Ces médias ne pourront plus être rétablis depuis le journal.' }))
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
            if (await confirmer({ titre: 'Supprimer toutes les fiches ?', danger: true, action: 'Tout supprimer', mot: 'TOUT SUPPRIMER', texte: `${pluriel(t.nombres.jeux, 'jeu', 'jeux')} et leurs médias. Téléchargez d’abord une copie.` }))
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
