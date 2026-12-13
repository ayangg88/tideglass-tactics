// Tideglass Tactics — entry packager.
// Copies the static game and its four screenshots into the output directory,
// then writes the make.fun dossier describing them.

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError } from './vendor/makefun-game.ts';

const here = dirname(fileURLToPath(import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';

const CAPS = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function copyTree(name: string): void {
  const from = join(here, name);
  if (!existsSync(from)) {
    throw new Error(`missing ${name}/ next to main.ts — nothing to package`);
  }
  cpSync(from, join(outputDir, name), { recursive: true });
  console.log(`copied ${name}/ -> ${join(outputDir, name)}`);
}

function main(): void {
  mkdirSync(outputDir, { recursive: true });
  copyTree('game');
  copyTree('screenshots');
  const dossier = buildDossier(outputDir, CAPS);
  writeFileSync(join(outputDir, 'dossier.json'), dossier);
  console.log(`wrote dossier.json (${Buffer.byteLength(dossier)} bytes)`);
}

try {
  main();
} catch (error) {
  if (error instanceof DossierError) {
    console.error(`dossier refused (${error.limit ?? 'input'}): ${error.message}`);
  } else {
    console.error(error instanceof Error ? error.message : String(error));
  }
  process.exit(1);
}
