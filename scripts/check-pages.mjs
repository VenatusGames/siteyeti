import { readFileSync, statSync } from 'node:fs';
import { resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { previewBranches } from './pages-routes.mjs';

const [output, ...entries] = process.argv.slice(2);
if (!output) {
  throw new Error('Usage: node scripts/check-pages.mjs <output-directory> [<entry-point>...]');
}
const outputUrl = pathToFileURL(resolve(output) + sep);
if (entries.length === 0) {
  const revisions = JSON.parse(readFileSync(new URL('../revisions.json', outputUrl), 'utf8'));
  entries.push('index.html');
  for (const preview of previewBranches) {
    if (revisions[preview]) entries.push(`${preview}/index.html`);
  }
}
const siteUrl = new URL('https://siteyeti.dev/');
const assetTags = /<(?:script|link|img|image|source|audio|video)\b[^>]*>/gi;
const assetAttributes = /\s(?:src|href|poster)\s*=\s*(["'])(.*?)\1/gi;
const cssUrls = /url\(\s*(["']?)([^"')]+)\1\s*\)/gi;

for (const entry of entries) {
  const entryUrl = new URL(entry, siteUrl);
  const route = new URL('.', entryUrl).pathname;
  const html = readFileSync(new URL(entry, outputUrl), 'utf8');
  const pending = [];
  const checked = new Set();
  for (const [tag] of html.matchAll(assetTags)) {
    for (const [, , reference] of tag.matchAll(assetAttributes)) {
      if (!reference.startsWith('#')) pending.push(new URL(reference, entryUrl));
    }
  }

  for (const asset of pending) {
    if (asset.origin !== siteUrl.origin || checked.has(asset.pathname)) continue;
    if (!asset.pathname.startsWith(route) ||
        (route === '/' && previewBranches.some((preview) => asset.pathname.startsWith(`/${preview}/`)))) {
      throw new Error(entry + ' references an asset outside ' + route + ': ' + asset.pathname);
    }
    const file = new URL('.' + asset.pathname, outputUrl);
    if (!statSync(file, { throwIfNoEntry: false })?.isFile()) {
      throw new Error(entry + ' references a missing asset: ' + asset.pathname);
    }
    checked.add(asset.pathname);

    if (asset.pathname.endsWith('.css')) {
      const css = readFileSync(file, 'utf8');
      for (const [, , reference] of css.matchAll(cssUrls)) {
        if (!reference.startsWith('#')) pending.push(new URL(reference, asset));
      }
    }
  }
  console.log(entry + ' verified ' + checked.size + ' local assets');
}
