// Lit .env.local pour les scripts, sans rien afficher.
import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';

export const env = parseEnv(readFileSync(new URL('../.env.local', import.meta.url), 'utf8')) as Record<string, string>;
