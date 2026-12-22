import { writeFileSync, renameSync } from 'node:fs';
import { render, seed } from './render.mjs';
import { pathToFileURL } from 'node:url';
export function exportSite(pages) {
  for(const [file,html] of Object.entries(pages)) {
    const path = new URL('../'+file,import.meta.url);
    const staging = new URL('../'+file+'.new',import.meta.url);
    writeFileSync(staging,html);
    renameSync(staging,path);
  }
}
if(process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { readContent } = await import('./storage.mjs');
  exportSite(render(readContent().content || seed));
}
