// Offline syntax validation for every source file (including JSX),
// using the @babel/parser already in devDependencies.
import { parse } from '@babel/parser';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const roots = ['src', 'test', 'scripts'];
let failed = 0;
let checked = 0;

function walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) walk(path);
    else if (/\.(js|mjs)$/.test(entry.name)) {
      checked += 1;
      try {
        parse(readFileSync(path, 'utf8'), {
          sourceType: 'module',
          plugins: ['jsx'],
        });
        console.log(`ok   ${path}`);
      } catch (error) {
        failed += 1;
        console.error(`FAIL ${path}: ${error.message}`);
      }
    }
  }
}

for (const root of roots) walk(root);
console.log(`\n${checked - failed}/${checked} files parse cleanly`);
process.exit(failed ? 1 : 0);
