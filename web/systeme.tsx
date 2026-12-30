// Fiche d’un système : identité et catalogue de médias.
import { useRef, useState } from 'preact/hooks';
import { adresseMediaSysteme, api, compte, nomRegion, octets, pluriel, REGIONS, TYPES_SYSTEME, useApi } from './api';
import { annoncer, Attente, Bouton, Champ, Choix, confirmerSuppression, Dialogue, Icone, Panne, signaler, Vide, Zone } from './composants';
import { Entete } from './chrome';

const GROUPES: [string, string[]][] = [
  ['Logos', ['logo', 'logo-mono', 'logo-blanc', 'logo-noir', 'icone']],
  ['Wheel', ['wheel', 'wheel-fond']],
  ['Bezels', ['bezel-4-3', 'bezel-16-9', 'bezel-16-10', 'bezel-32-9', 'bezel-yoko', 'bezel-tate']],
  ['Machine', ['photo', 'controleur', 'support', 'support-vierge', 'etiquette', 'marquee', 'schema']],
  ['Boîte', ['box-face', 'box-dos', 'box-tranche-g', 'box-tranche-d', 'box-dessus', 'box-dessous', 'box-3D']],
  ['Ambiance', ['wallpaper', 'fanart', 'video', 'manuel']],
];

const optionsRegions = (r: string): [string, string][] => Object.entries(r in REGIONS ? REGIONS : { ...REGIONS, [r]: nomRegion(r) });

function formatFichier(o: Uint8Array, nom: string): string | null {
  const t = String.fromCharCode(...o.slice(0, 16));
  if (t.startsWith('\x89PNG')) return 'png';
  if (t.startsWith('\xff\xd8\xff')) return 'jpg';
  if (t.startsWith('RIFF') && t.slice(8, 12) === 'WEBP') return 'webp';
  if (t.startsWith('GIF8')) return 'gif';
  if (t.slice(4, 8) === 'ftyp') return 'mp4';
  if (t.startsWith('\x1a\x45\xdf\xa3')) return 'webm';
  if (/\.ai$/i.test(nom) && (t.startsWith('%PDF-') || t.startsWith('%!PS'))) return 'ai';
  if (t.startsWith('%PDF-')) return 'pdf';
  if (t.startsWith('%!PS')) return 'ai';
  const txt = new TextDecoder().decode(o.slice(0, 200)).trim();
  if (/^<\?xml[\s>]|^<svg[\s>]/i.test(txt)) return 'svg';
  return null;
}

async function envoyer(systeme: string, fichier: File, type: string, region: string, variante: string) {
  const contenu = new Uint8Array(await fichier.arrayBuffer());
  const f = formatFichier(contenu, fichier.name);
  if (!f) throw new Error(`« ${fichier.name} » : ce format n’est pas accepté.`);
  if ((f === 'svg' || f === 'ai') && !compte.premium)
    throw new Error('Les fichiers SVG et AI sont réservés aux membres premium et à l’admin.');
  const sha1 = [...new Uint8Array(await crypto.subtle.digest('SHA-1', contenu))].map((x) => x.toString(16).padStart(2, '0')).join('');
  const { medias } = await api('POST', `systemes/${systeme}/medias`, {
    medias: [{ type, region, variante, sha1, format: f, taille: contenu.length }],
  });
  const m = medias[0];
  if (m.etat === 'a_envoyer') {
    await new Promise<void>((ok, non) => {
      const x = new XMLHttpRequest();
      x.open(m.methode, m.url);
      for (const [k, v] of Object.entries(m.entetes)) x.setRequestHeader(k, v as string);
      x.onload = () => (x.status < 300 ? ok() : non(new Error(`Le stockage a refusé « ${fichier.name} ».`)));
      x.onerror = () => non(new Error('Envoi interrompu.'));
      x.send(contenu);
    });
    const fin = await api('POST', `systemes/${systeme}/medias/fin`, { medias: [sha1] });
    const rate = fin.medias.find((y: any) => y.etat !== 'present');
    if (rate) throw new Error(`« ${fichier.name} » : ${rate.erreur}`);
  }
}

export function FicheSysteme({ id }: { id: string }) {
  const { donnees, erreur, recharger } = useApi(`systemes/${id}`);
  const [edit, ouvrir] = useState(false);
  if (erreur) return <><Entete titre="Système" retour="#/systemes" /><Panne erreur={erreur} recharger={recharger} /></>;
  if (!donnees) return <><Entete titre="Système" retour="#/systemes" /><Attente /></>;
  const s = donnees.fiche;
  const medias: any[] = s.medias ?? [];
  const logo = medias.find((m) => m.type === 'logo' && m.format !== 'ai') ?? medias.find((m) => m.type === 'wheel');
  const wheel = medias.find((m) => m.type === 'wheel' || m.type === 'wheel-fond');
  const tate = medias.some((m) => m.type === 'bezel-tate');
  return (
    <>
      <Entete titre={s.nom} retour="#/systemes" sousTitre={[s.fabricant, s.annee].filter(Boolean).join(' · ') || undefined}>
        <Bouton icone="sports_esports" href={'#/jeux?systeme=' + s.id} disabled={!s.jeux}>Voir les jeux</Bouton>
        {compte.role === 'admin' && <Bouton genre="plein" icone="edit" onClick={() => ouvrir(true)}>Modifier</Bouton>}
      </Entete>
      <div class="k3-layout-grid">
        <k3-card variant="filled" class="k3-col-full">
          <div class="systeme-tete">
          {wheel && logo ? (
            <div class="wheel-pack" title="Aperçu wheel + logo">
              <img class="wheel-fond" src={adresseMediaSysteme(wheel.id)} alt="" />
              {logo.format !== 'svg' && <img class="wheel-logo" src={adresseMediaSysteme(logo.id)} alt="" />}
            </div>
          ) : logo && logo.format !== 'ai' ? <img class="systeme-logo" src={adresseMediaSysteme(logo.id)} alt="" /> : null}
          <div class="pile">
            <p class="k3-title-medium">{[s.fabricant, s.categorie, s.annee].filter(Boolean).join(' · ')}</p>
            <p class="k3-body-medium">{pluriel(s.jeux ?? 0, 'jeu', 'jeux')} · identifiant {s.id}</p>
            {s.alias?.length ? <p class="k3-body-medium doux">Aussi : {s.alias.join(', ')}</p> : null}
            {s.lanceurs && Object.keys(s.lanceurs).length ? (
              <ul class="lanceurs">
                {Object.entries(s.lanceurs as Record<string, string[]>).map(([nom, valeurs]) => (
                  <li key={nom}><span>{nom}</span> {valeurs.join(', ')}</li>
                ))}
              </ul>
            ) : null}
          </div>
          </div>
        </k3-card>
        {GROUPES.map(([titre, types]) => (
          <k3-card variant="filled" class="demi" key={titre}>
            <h2 slot="headline">{titre}</h2>
            <ul class="galerie">
              {types.map((type) => {
                const lot = medias.filter((m) => m.type === type);
                const indispo = type === 'bezel-tate' && !tate && s.categorie !== 'arcade' && !(s.jeux > 0);
                return (
                  <li key={type}>
                    <div class="media-slot">
                      <strong class="k3-title-small">{TYPES_SYSTEME[type]}</strong>
                      {indispo && !lot.length ? <small class="k3-body-small doux">Non disponible pour ce système</small> : null}
                      {lot.map((m) => (
                        <figure key={m.id}>
                          {m.format === 'mp4' || m.format === 'webm' ? <Icone nom="movie" taille={36} />
                            : m.format === 'pdf' || m.format === 'ai' ? <Icone nom="description" taille={36} />
                            : <img src={adresseMediaSysteme(m.id)} alt="" />}
                          <figcaption>
                            <small class="k3-body-small doux">{nomRegion(m.region)}{m.variante ? ` · ${m.variante}` : ''} · {m.format} · {octets(m.taille)}</small>
                            {compte.role === 'admin' && <Bouton genre="texte" icone="delete" onClick={async () => {
                              if (await confirmerSuppression(TYPES_SYSTEME[type] ?? type, 'Le fichier partira en corbeille.'))
                                api('DELETE', `medias-systemes/${m.id}`).then(recharger, signaler);
                            }}>Retirer</Bouton>}
                          </figcaption>
                        </figure>
                      ))}
                    </div>
                  </li>
                );
              })}
            </ul>
            {compte.role === 'admin' && <AjoutMedia systeme={id} types={types} recharger={recharger} />}
          </k3-card>
        ))}
      </div>
      {edit && <EditerSysteme s={s} fermer={(c) => (ouvrir(false), c && recharger())} />}
    </>
  );
}

function AjoutMedia({ systeme, types, recharger }: { systeme: string; types: string[]; recharger: () => void }) {
  const [type, poserType] = useState(types[0]!);
  const [region, poserRegion] = useState('wor');
  const [variante, poserVariante] = useState('');
  const champ = useRef<HTMLInputElement>(null);
  const [occupe, attendre] = useState(false);
  return (
    <div class="depot">
      <div class="duo">
        <Choix nom="Type" valeur={type} changer={poserType} options={types.map((t) => [t, TYPES_SYSTEME[t] ?? t])} />
        <Choix nom="Région" valeur={region} changer={poserRegion} options={optionsRegions(region)} />
        <Champ nom="Variante" valeur={variante} changer={poserVariante} aide="Facultatif : carbon, steel, 32x32…" />
      </div>
      <p class="k3-body-small doux">PNG pour tout le monde. SVG et AI : admin et premium. Plusieurs fonds, icônes ou wheels possibles via la variante.</p>
      <input ref={champ} type="file" hidden multiple accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml,video/mp4,video/webm,application/pdf,.ai,.svg"
        onChange={(e) => {
          const f = [...(e.currentTarget.files ?? [])];
          e.currentTarget.value = '';
          void (async () => {
            attendre(true);
            try {
              for (const x of f) await envoyer(systeme, x, type, region, variante);
              if (f.length) {
                recharger();
                annoncer(pluriel(f.length, 'média ajouté', 'médias ajoutés') + '.');
              }
            } catch (err) {
              signaler(err);
            }
            attendre(false);
          })();
        }} />
      <Bouton genre="plein" icone="upload" occupe={occupe} onClick={() => champ.current?.click()}>Ajouter des fichiers</Bouton>
    </div>
  );
}

export function EditerSysteme({ s, fermer }: { s: any; fermer: (change: boolean) => void }) {
  const nouveau = !!s.nouveau;
  const [f, poser] = useState({ ...s, annee: String(s.annee ?? ''), ordre: String(s.ordre ?? 1000), alias: Array.isArray(s.alias) ? s.alias.join('\n') : (s.alias ?? '') });
  const [occupe, attendre] = useState(false);
  const champ = (c: string) => ({ valeur: f[c], changer: (v: string) => poser({ ...f, [c]: v }) });
  return (
    <Dialogue titre={nouveau ? 'Nouveau système' : s.nom} fermer={() => fermer(false)}>
      <form
        class="formulaire"
        onSubmit={async (e) => {
          e.preventDefault();
          attendre(true);
          try {
            const corps = { ...f, alias: String(f.alias).split('\n').map((a: string) => a.trim()).filter(Boolean) };
            await api(nouveau ? 'POST' : 'PUT', nouveau ? 'systemes' : `systemes/${s.id}`, corps);
            annoncer('Système enregistré.');
            if (nouveau) location.hash = '#/systemes/' + f.id;
            fermer(true);
          } catch (x) {
            signaler(x);
            attendre(false);
          }
        }}
      >
        <Champ nom="Identifiant" {...champ('id')} disabled={!nouveau} required pattern="[a-z0-9][a-z0-9\-]*" autocapitalize="none" spellcheck={false}
          aide={nouveau ? 'Le même que dans ScreenBox : minuscules, chiffres et tirets.' : undefined} />
        <Champ nom="Nom" {...champ('nom')} required />
        <Champ nom="Fabricant" {...champ('fabricant')} aide="Le nom crée ou retrouve la fiche fabricant." />
        <div class="duo">
          <Champ nom="Catégorie" {...champ('categorie')} />
          <Champ nom="Année" {...champ('annee')} inputMode="numeric" />
          <Champ nom="Ordre" {...champ('ordre')} inputMode="numeric" />
        </div>
        <Zone nom="Autres noms, un par ligne" {...champ('alias')} />
        <div class="actions">
          {!nouveau && (
            <Bouton genre="danger" icone="delete" class="gauche" onClick={async () => {
              const oui = await confirmerSuppression(
                s.nom,
                s.jeux ? `Ses ${pluriel(s.jeux, 'jeu', 'jeux')} partiront aussi. Le journal permet de revenir en arrière.` : 'Le journal permet de revenir en arrière.',
                { mot: s.jeux ? 'SUPPRIMER' : undefined },
              );
              if (oui) api('DELETE', `systemes/${s.id}`).then(() => (annoncer('Système supprimé.'), location.hash = '#/systemes'), signaler);
            }}>Supprimer</Bouton>
          )}
          <Bouton genre="texte" onClick={() => fermer(false)}>Annuler</Bouton>
          <Bouton type="submit" genre="plein" occupe={occupe}>Enregistrer</Bouton>
        </div>
      </form>
    </Dialogue>
  );
}
