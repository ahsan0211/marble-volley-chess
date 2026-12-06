import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
export const output = new URL('../../docs/knightcap-chess/index.html', import.meta.url);

export function buildStandalone() {
  const shell = read('../src/shell.html');
  if (!shell.includes('/*ENGINE*/') || !shell.includes('/*APP*/')) {
    throw new Error('Chess template is missing a source placeholder.');
  }
  const content = shell
    .replace('/*ENGINE*/', () => read('../src/engine.js'))
    .replace('/*APP*/', () => read('../src/app.js'));
  const boundary = content.indexOf('</style>') + '</style>'.length;
  return '<!doctype html><html lang="en"><head><meta charset="utf-8">'
    + '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">'
    + '<style>:root{padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px)}body{margin:0}[hidden]{display:none!important}</style>\n'
    + content.slice(0, boundary) + '</head><body>' + content.slice(boundary) + '</body></html>\n';
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  writeFileSync(output, buildStandalone());
}
