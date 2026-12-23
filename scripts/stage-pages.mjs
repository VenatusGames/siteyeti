import { execFileSync } from 'node:child_process';
import { appendFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { previewBranches } from './pages-routes.mjs';

const branch = process.env.GITHUB_REF_NAME;
const repository = process.env.GITHUB_REPOSITORY;
const snapshot = 'snapshot';
const stateRef = 'refs/tags/siteyeti-pages-state';
const site = 'snapshot/site';
const build = 'current/dist';

if (branch !== 'main' && !previewBranches.includes(branch)) {
  throw new Error(`No Pages deployment path for branch ${branch}.`);
}

const git = (...args) => execFileSync('git', ['-C', snapshot, ...args], { encoding: 'utf8' }).trim();

console.log(`Looking up the last successful Pages snapshot for the ${branch} deployment.`);
execFileSync('git', ['init', '--quiet', '--initial-branch=pages-snapshot', snapshot]);
git('remote', 'add', 'origin', `https://github.com/${repository}.git`);
git('config', 'core.autocrlf', 'false');

let tip = '';
let lastSnapshot;
if (git('ls-remote', '--refs', 'origin', stateRef)) {
  git('fetch', '--quiet', '--no-tags', 'origin', stateRef);
  tip = git('rev-parse', 'FETCH_HEAD');
  git('update-ref', 'HEAD', tip);

  // Candidates are recorded before Pages deploys. Reuse only a successful attempt.
  for (const commit of git('log', '--first-parent', '--format=%H %s', tip).split(/\r?\n/)) {
    const match = /^([0-9a-f]+) Pages run ([0-9]+) attempt ([0-9]+)$/.exec(commit);
    if (!match) throw new Error(`Unexpected commit in ${stateRef}: ${commit}`);

    const [, candidate, runId, attempt] = match;
    const endpoint = `repos/${repository}/actions/runs/${runId}/attempts/${attempt}`;
    const conclusion = execFileSync('gh', ['api', endpoint, '--jq', '.conclusion'], { encoding: 'utf8' }).trim();
    console.log(`Snapshot ${candidate} from run ${runId} attempt ${attempt}: ${conclusion}`);
    if (conclusion === 'success') {
      lastSnapshot = candidate;
      break;
    }
  }
}
appendFileSync(process.env.GITHUB_OUTPUT, `tip=${tip}\n`);

let revisions = {};
if (lastSnapshot) {
  git('archive', '--format=tar', '--output=previous.tar', lastSnapshot);
  mkdirSync('previous');
  execFileSync('tar', ['-xf', 'snapshot/previous.tar', '-C', 'previous'], { stdio: 'inherit' });
  unlinkSync('snapshot/previous.tar');
  revisions = JSON.parse(readFileSync('previous/revisions.json', 'utf8'));
  // Older homepage builds retained preview metadata even when they omitted the
  // entire directory. Keep validating every directory that actually shipped.
  const published = readdirSync('previous/site');
  for (const preview of previewBranches) {
    if (revisions[preview] && !published.includes(preview)) {
      console.warn(`Ignoring stale /${preview}/ revision because the published snapshot has no /${preview}/ directory.`);
      delete revisions[preview];
    }
  }
} else if (branch !== 'main') {
  throw new Error(`Deploy main successfully before the first ${branch} deployment.`);
} else {
  console.log('No successful snapshot found. Preparing the first production deployment.');
}

if (branch === 'main') {
  console.log('Replacing the production site at /.');
  for (const preview of previewBranches) {
    if (existsSync(`${build}/${preview}`)) {
      throw new Error(`The production build uses /${preview}/, which is reserved for the ${preview} branch.`);
    }
  }
  cpSync(build, site, { recursive: true });
  for (const preview of previewBranches) {
    if (!revisions[preview]) continue;
    console.log(`Keeping /${preview}/ from commit ${revisions[preview].sha}.`);
    cpSync(`previous/site/${preview}`, `${site}/${preview}`, { recursive: true });
  }
} else {
  console.log(`Replacing the preview at /${branch}/.`);
  for (const [publishedBranch, revision] of Object.entries(revisions)) {
    if (publishedBranch === branch) continue;
    const route = publishedBranch === 'main' ? '/' : `/${publishedBranch}/`;
    console.log(`Keeping ${route} from commit ${revision.sha}.`);
  }
  mkdirSync(site);
  for (const entry of readdirSync('previous/site')) {
    if (entry === branch) continue;
    cpSync(`previous/site/${entry}`, `${site}/${entry}`, { recursive: true });
  }
  cpSync(build, `${site}/${branch}`, { recursive: true });
}

revisions[branch] = {
  sha: process.env.GITHUB_SHA,
  subject: execFileSync('git', ['-C', 'current', 'log', '-1', '--format=%s', 'HEAD'], { encoding: 'utf8' }).trim(),
};
writeFileSync('snapshot/revisions.json', JSON.stringify(revisions, null, 2) + '\n');
