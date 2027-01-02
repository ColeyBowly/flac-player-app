// Loads the parts of the game that need no browser. The rules live beside drawing code, so that is left out.
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
const folder = mkdtempSync(join(tmpdir(), 'faceplate-')), read = f => readFileSync(new URL('../ui/src/' + f, import.meta.url), 'utf8');
// Node runs TypeScript only when it can be erased, and constructor parameters that declare fields cannot.
const fields = s => s.replace(/constructor\(([^{]*)\) \{/g, (_, args) => { const own = [...args.matchAll(/(?:private |readonly )+(\w+)/g)].map(m => m[1]); return `${own.map(n => n + ': any;').join(' ')} constructor(${args.replace(/private |readonly /g, '')}) {${own.map(n => ` this.${n} = ${n};`).join('')}`; });
const load = async (name, source) => { const f = join(folder, name); writeFileSync(f, fields(source)); return import(pathToFileURL(f)); };
export const { Round, OPEN } = await load('highway.mts', read('highway.ts').split(/\r?\nconst LINE = /)[0].replace(/^import .*$/gm, '').replaceAll(/: RGB\[\]/g, ''));
export const crowd = await load('crowd.mts', read('crowd.ts').replace(/^import .*$/gm, ''));
export const battle = await load('battle.mts', read('battle.ts').replace(/^import .*$/gm, ''));
export const { Pace } = await load('pace.mts', read('pace.ts'));
export const clean = () => rmSync(folder, { recursive: true });
