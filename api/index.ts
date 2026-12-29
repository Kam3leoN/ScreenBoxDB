// Porte d'entrée unique sur Vercel (voir les réécritures de vercel.json).
import { dangerouslyDeleteByTag, waitUntil } from '@vercel/functions';
import { creerApp } from '../serveur/app.js';
import { ouvrirPg } from '../serveur/bd.js';
import { lireConfig } from '../serveur/config.js';
import { ouvrirS3 } from '../serveur/stockage.js';

const app = creerApp({
  config: lireConfig(process.env),
  bd: ouvrirPg(process.env.DATABASE_URL ?? ''),
  stockage: ouvrirS3(process.env),
  attendre: waitUntil,
  purger: async (etiquettes) => {
    for (let i = 0; i < etiquettes.length; i += 16) await dangerouslyDeleteByTag(etiquettes.slice(i, i + 16));
  },
});

export default { fetch: (r: Request) => app.traiter(r) };
