// Sauvegarde et restauration complètes (fiches + médias) dans un dossier.
//   npm run sauvegarder -- [dossier]     reprend là où elle s'était arrêtée
//   npm run restaurer -- <dossier>       accepte aussi un dossier fait par « Tout télécharger »
// SBDB_URL et SBDB_MOT_DE_PASSE remplacent .env.local (essais).
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { env } from './env.js';

const adresse = (process.env.SBDB_URL || env.PUBLIC_URL!).replace(/\/$/, '');
const [action, choix] = process.argv.slice(2);
const dossier = resolve(choix || 'sauvegarde');
const sha1 = (o: Uint8Array) => createHash('sha1').update(o).digest('hex');

async function demander(url: string, init?: RequestInit): Promise<Response> {
  for (let essai = 0; ; essai++) {
    const r = await fetch(url, init);
    if (r.ok) return r;
    if (r.headers.get('x-vercel-mitigated')) throw new Error('Vercel a mis cette adresse IP en pause (trop de demandes rapprochées). Relancez plus tard : la sauvegarde reprendra.');
    const j = (await r.json().catch(() => null)) as any;
    if (essai >= 5 || !(j?.code === 'SBDB-RYTHME' || r.status === 503)) throw new Error(j?.header?.error || `Réponse ${r.status}.`);
    await new Promise((ok) => setTimeout(ok, Number(r.headers.get('retry-after') || 5) * 1000));
  }
}

const co = await demander(`${adresse}/api/admin/connexion`, {
  method: 'POST',
  headers: { Origin: adresse, 'Content-Type': 'application/json' },
  body: JSON.stringify({ identifiant: 'Kam3leoN', motdepasse: process.env.SBDB_MOT_DE_PASSE || env.ADMIN_PASSWORD }),
});
const cookie = co.headers.get('set-cookie')!.split(';')[0]!;
const { csrf } = (await co.json()) as { csrf: string };
const api = async (methode: string, chemin: string, corps?: unknown): Promise<any> =>
  (
    await demander(`${adresse}/api/admin/${chemin}`, {
      method: methode,
      headers: { cookie, 'X-CSRF': csrf, Origin: adresse, 'Content-Type': 'application/json' },
      body: corps === undefined ? undefined : JSON.stringify(corps),
    })
  ).json();
const parQuatre = async <T>(liste: T[], faire: (x: T) => Promise<void>) => {
  const file = [...liste];
  await Promise.all(Array.from({ length: 4 }, async () => { for (let x = file.shift(); x; x = file.shift()) await faire(x); }));
};
const ecrire = (chemin: string, contenu: string | Uint8Array) => {
  mkdirSync(dirname(chemin), { recursive: true });
  writeFileSync(chemin + '.partiel', contenu);
  renameSync(chemin + '.partiel', chemin);
};

if (action === 'sauvegarder') {
  const tout = { format: 'screenbox-db/1', date: new Date().toISOString(), systemes: [] as unknown[], fiches: [] as unknown[] };
  for (let curseur: string | null = ''; curseur !== null; ) {
    const p: any = await api('GET', `export?curseur=${curseur}`);
    tout.systemes.push(...p.systemes);
    tout.fiches.push(...p.fiches);
    curseur = p.suivant;
  }
  ecrire(join(dossier, `fiches-${tout.date.slice(0, 10)}.json`), JSON.stringify(tout, null, 1));
  const medias: { url: string; fichier: string; sha1: string }[] = [];
  for (let curseur: string | null = ''; curseur !== null; ) {
    const { response }: any = await (await demander(`${adresse}/api2/manifest?curseur=${curseur}`)).json();
    medias.push(...response.medias);
    curseur = response.suivant;
  }
  let recus = 0;
  await parQuatre(medias, async (m) => {
    const chemin = join(dossier, 'medias', m.fichier);
    if (existsSync(chemin) && sha1(readFileSync(chemin)) === m.sha1) return;
    const o = new Uint8Array(await (await demander(m.url)).arrayBuffer());
    if (sha1(o) !== m.sha1) throw new Error(`Fichier abîmé en route : ${m.fichier}`);
    ecrire(chemin, o);
    recus++;
  });
  console.log(`${tout.systemes.length} systèmes, ${tout.fiches.length} fiches, ${medias.length} médias (${recus} téléchargés) dans ${dossier}`);
} else if (action === 'restaurer' && choix) {
  const nom = readdirSync(dossier).filter((f) => /^fiches-.*\.json$/.test(f)).sort().at(-1);
  if (!nom) throw new Error('Aucun fichier fiches-….json dans ce dossier.');
  const tout = JSON.parse(readFileSync(join(dossier, nom), 'utf8'));
  const chemins = new Map<string, string>();
  if (existsSync(join(dossier, 'medias')))
    for (const f of readdirSync(join(dossier, 'medias'), { recursive: true, withFileTypes: true }))
      if (f.isFile() && !f.name.endsWith('.partiel')) {
        const c = join(f.parentPath, f.name);
        chemins.set(sha1(readFileSync(c)), c);
      }
  const lot = crypto.randomUUID();
  const bilan = { crees: 0, modifies: 0, inchanges: 0, envoyes: 0, absents: 0, erreurs: [] as string[] };
  // Par 50 : les adresses d'envoi ne valent que 30 minutes.
  for (let i = 0; i === 0 || i < tout.fiches.length; i += 50) {
    const r = await api('POST', 'import', { format: tout.format, lot, systemes: i ? [] : tout.systemes, fiches: tout.fiches.slice(i, i + 50) });
    for (const k of ['crees', 'modifies', 'inchanges'] as const) bilan[k] += r[k];
    bilan.erreurs.push(...r.erreurs);
    const parJeu = new Map<number, string[]>();
    const faits = new Map<string, Promise<void>>();
    await parQuatre(r.medias as any[], async (m) => {
      const c = chemins.get(m.sha1);
      if (!c) return void bilan.absents++;
      if (!faits.has(m.sha1))
        faits.set(m.sha1, (async () => {
          const p = await fetch(m.url, { method: m.methode, headers: m.entetes, body: readFileSync(c) });
          if (!p.ok) throw new Error(`Le stockage a refusé ${c} (${p.status}).`);
          bilan.envoyes++;
        })());
      await faits.get(m.sha1);
      parJeu.set(m.jeu, [...(parJeu.get(m.jeu) ?? []), m.sha1]);
    });
    for (const [jeu, liste] of parJeu)
      for (let k = 0; k < liste.length; k += 40) {
        const f = await api('POST', 'medias/fin', { jeu, medias: liste.slice(k, k + 40) });
        bilan.erreurs.push(...f.medias.filter((m: any) => m.etat !== 'present').map((m: any) => `${m.sha1} : ${m.erreur ?? m.etat}`));
      }
  }
  console.log(JSON.stringify(bilan, null, 1));
  if (bilan.erreurs.length || bilan.absents) process.exitCode = 1;
} else {
  console.log('npm run sauvegarder -- [dossier]\nnpm run restaurer -- <dossier>');
  process.exitCode = 1;
}
