import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** Where everything on record was found: the list at the end of docs/rules-research.md, by the short names it uses. */
export const RECORDS: Record<string, string> = Object.fromEntries([...readFileSync(join(process.cwd(), 'docs/rules-research.md'), 'utf8').matchAll(/^\[([\w-]+)\]: (\S+)$/gm)].map(([, name, url]) => [name, url]));
