import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';

const files = ['index.html', 'style.css', 'app.mjs', 'model.mjs'];
const check = process.argv.includes('--check');
const dest = new URL('../dist/', import.meta.url);
if (!check) await mkdir(dest, { recursive: true });
const extras = (await readdir(dest)).filter((name) => !files.includes(name));
if (extras.length) throw new Error('Unexpected files in dist: ' + extras.join(', '));

for (const file of files) {
  const source = await readFile(new URL('../src/' + file, import.meta.url));
  const output = new URL(file, dest);
  if (!check) await writeFile(output, source);
  else if (!source.equals(await readFile(output))) throw new Error('Rebuild required: ' + file);
  console.log(createHash('sha256').update(source).digest('hex') + '  ' + file);
}
