import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { resolve,dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { seed } from './render.mjs';

export const root = dirname(dirname(fileURLToPath(import.meta.url)));
export const privateDir = resolve(process.env.DG_DATA || resolve(root,'../.delguericos-private'));
if(privateDir.toLowerCase().startsWith(root.toLowerCase())) throw Error('Keep DG_DATA outside the website.');
mkdirSync(privateDir,{recursive:true,mode:0o700});
export const db = new DatabaseSync(resolve(privateDir,'editor.sqlite'));
db.exec(`
  PRAGMA busy_timeout=4000;
  CREATE TABLE IF NOT EXISTS staff(email TEXT PRIMARY KEY, hash TEXT, owner INTEGER, active INTEGER);
  CREATE TABLE IF NOT EXISTS invitations(token TEXT PRIMARY KEY, email TEXT, owner INTEGER, expires INTEGER);
  CREATE TABLE IF NOT EXISTS revisions(version INTEGER PRIMARY KEY, email TEXT, at INTEGER, change TEXT, content TEXT);
`);
export function readContent(){
  const last=db.prepare('SELECT version,content FROM revisions ORDER BY version DESC LIMIT 1').get();
  return last ? {version:last.version,content:JSON.parse(last.content)} : {version:0,content:structuredClone(seed)};
}
