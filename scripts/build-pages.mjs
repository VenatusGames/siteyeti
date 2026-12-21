import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { posix } from 'node:path';

const source = new URL('../', import.meta.url);
const output = new URL('dist/', source);
const assetUrls = new Map();

function writeOutput(path, contents) {
  const destination = new URL(path, output);
  mkdirSync(new URL('.', destination), { recursive: true });
  writeFileSync(destination, contents);
}

function versionAsset(path, contents = readFileSync(new URL(path, source))) {
  const extension = posix.extname(path);
  const hash = createHash('sha256').update(contents).digest('hex').slice(0, 16);
  const versionedPath = path.slice(0, -extension.length) + '-' + hash + extension;
  writeOutput(versionedPath, contents);
  assetUrls.set(path, versionedPath);
  return versionedPath;
}

function assetUrl(path) {
  return assetUrls.get(path) ?? versionAsset(path);
}

// Version CSS dependencies first so a font change also gives the stylesheet a new URL.
const stylesheet = readFileSync(new URL('style.css', source), 'utf8').replace(
  /url\((["']?)(assets\/[\w./-]+)\1\)/g,
  (_, quote, path) => 'url(' + quote + assetUrl(path) + quote + ')',
);
versionAsset('style.css', stylesheet);

// Social cards need absolute image URLs, including the versioned filename.
const html = readFileSync(new URL('index.html', source), 'utf8').replace(
  /(\scontent=["']https:\/\/siteyeti\.dev\/)(assets\/[\w./-]+)/g,
  (_, prefix, path) => prefix + assetUrl(path),
).replace(
  /(\s(?:src|href)=)(["'])((?:assets\/[\w./-]+)|(?:[\w-]+\.(?:js|css)))\2/g,
  (_, attribute, quote, path) => attribute + quote + assetUrl(path) + quote,
);
writeOutput('index.html', html);
writeOutput('assets/Fredoka-OFL.txt', readFileSync(new URL('assets/Fredoka-OFL.txt', source)));
writeOutput('assets/liquid-glass-LICENSE.txt', readFileSync(new URL('vendor/liquid-glass/LICENSE', source)));
