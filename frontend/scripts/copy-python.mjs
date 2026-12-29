// Puts the browser version of Python in public/python, so the coding round can run answers without another website.
// Runs before "dev" and "build". The folder is made from node_modules, so it is not kept in git.
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const from = path.dirname(createRequire(import.meta.url).resolve('pyodide/package.json'));
const to = path.resolve('public/python');
mkdirSync(to, { recursive: true });
for (const file of ['pyodide.mjs', 'pyodide.asm.mjs', 'pyodide.asm.wasm', 'python_stdlib.zip', 'pyodide-lock.json']) copyFileSync(path.join(from, file), path.join(to, file));
writeFileSync(path.join(to, 'LICENSE.txt'), `Pyodide, Mozilla Public License 2.0. Source: https://github.com/pyodide/pyodide
Python standard library, Python Software Foundation License. Source: https://github.com/python/cpython
`);
