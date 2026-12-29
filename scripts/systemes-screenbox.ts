// Lit les systèmes livrés avec ScreenBox (lecture seule).
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { z } from 'zod';
import { Systeme } from '../serveur/modeles.js';

export const DOSSIER = process.env.SBDB_SYSTEMES ?? 'G:\\_DEV\\ScreenBox-projet\\screenbox\\resources\\systems';

export interface SystemeScreenBox {
  id: string;
  name: string;
  manufacturer: string;
  folders: string[];
}

export function lireSystemes(dossier = DOSSIER): { bruts: SystemeScreenBox[]; systemes: z.output<typeof Systeme>[] } {
  const bruts = readdirSync(dossier)
    .filter((f) => f.endsWith('.json'))
    .map((f) => JSON.parse(readFileSync(join(dossier, f), 'utf8').replace(/^\uFEFF/, '')));
  return {
    bruts,
    systemes: bruts.map((s) =>
      Systeme.parse({
        id: s.id,
        nom: s.name,
        fabricant: s.manufacturer,
        categorie: s.category,
        annee: s.year ?? null,
        ordre: s.sortOrder,
        alias: [...(s.folders ?? []), ...Object.values(s.names ?? {})],
      }),
    ),
  };
}
