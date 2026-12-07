// Writes src/lib/design/looks.css from the palettes in looks.ts. A unit test fails if the file is
// out of date, so a palette change can't ship without it.
import { writeFileSync } from 'node:fs';
import { looksCss } from '../src/lib/design/looks.ts';

const file = new URL('../src/lib/design/looks.css', import.meta.url);
writeFileSync(file, looksCss());
console.log('Wrote src/lib/design/looks.css');
