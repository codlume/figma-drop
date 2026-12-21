import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

import {
  artifactNames,
  UPDATE_CHANNEL,
  UPDATE_FEED_KEY,
  updateBaseUrl,
  updateZipKey,
} from './release-artifacts.mjs';

export const USAGE =
  'Usage: node scripts/release-publish.mjs --tag vX.Y.Z --artifacts <dir> --notes-file <path>';

// Set all three to publish, or none to skip publishing.
export const CONFIG_VARIABLES = ['RELEASE_BASE_URL', 'R2_ACCOUNT_ID', 'R2_BUCKET'];
const CREDENTIAL_VARIABLES = ['AWS_ACCESS_KEY_ID', 'AWS_SECRET_ACCESS_KEY'];

export const HISTORY_LIMIT = 10;
export const ZIP_CACHE_CONTROL = 'public, max-age=31536000, immutable';
export const FEED_CACHE_CONTROL = 'no-store';
// release.yml appends the install notice after this line. It is for GitHub readers, not the app.
const INSTALL_NOTICE_MARKER = '<!-- figma-drop-install-notice -->';
const VERSION_PATTERN = /^(\d+)\.(\d+)\.(\d+)$/;

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

export function parsePublishArgs(argv) {
  let values;
  try {
    ({ values } = parseArgs({
      args: argv,
      options: {
        tag: { type: 'string' },
        artifacts: { type: 'string' },
        'notes-file': { type: 'string' },
      },
      strict: true,
      allowPositionals: false,
    }));
  } catch (error) {
    throw new Error(`${error.message}\n${USAGE}`, { cause: error });
  }
  const { tag, artifacts, 'notes-file': notesFile } = values;
  if (!tag || !artifacts || !notesFile) throw new Error(`Pass all three options.\n${USAGE}`);
  const version = tag.replace(/^v/, '');
  if (!tag.startsWith('v') || !VERSION_PATTERN.test(version)) {
    throw new Error(`Tag "${tag}" is not vX.Y.Z.\n${USAGE}`);
  }
  return { tag, version, artifactsDir: artifacts, notesFile };
}

// Returns null when publishing is not set up. A partial setup is a mistake, so it fails.
export function readPublishConfig(env) {
  if (CONFIG_VARIABLES.every((name) => !env[name])) return null;
  const missing = [...CONFIG_VARIABLES, ...CREDENTIAL_VARIABLES].filter((name) => !env[name]);
  if (missing.length > 0) {
    throw new Error(
      `Publishing the update feed needs ${[...CONFIG_VARIABLES, ...CREDENTIAL_VARIABLES].join(', ')}. Missing or empty: ${missing.join(', ')}. To skip publishing, leave ${CONFIG_VARIABLES.join(', ')} all empty.`,
    );
  }
  const { RELEASE_BASE_URL: baseUrl, R2_ACCOUNT_ID: accountId, R2_BUCKET: bucket } = env;
  // The account id becomes a host name label in the R2 endpoint.
  if (!/^[A-Za-z0-9-]{1,63}$/.test(accountId)) {
    throw new Error(`R2_ACCOUNT_ID ${JSON.stringify(accountId)} is not an account id.`);
  }
  if (!/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(bucket)) {
    throw new Error(`R2_BUCKET ${JSON.stringify(bucket)} is not an R2 bucket name.`);
  }
  return { baseUrl: updateBaseUrl(baseUrl), accountId, bucket };
}

export function stripInstallNotice(notes) {
  const lines = notes.split('\n');
  const marker = lines.findIndex((line) => line.trim() === INSTALL_NOTICE_MARKER);
  return (marker === -1 ? lines : lines.slice(0, marker)).join('\n').trimEnd();
}

function parseVersion(version) {
  const match = typeof version === 'string' && VERSION_PATTERN.exec(version);
  if (!match) throw new Error(`${JSON.stringify(version)} is not an X.Y.Z version.`);
  return match.slice(1).map(Number);
}

export function compareVersions(left, right) {
  const [a, b] = [parseVersion(left), parseVersion(right)];
  const index = a.findIndex((part, i) => part !== b[i]);
  return index === -1 ? 0 : Math.sign(a[index] - b[index]);
}

const isVersion = (value) => typeof value === 'string' && VERSION_PATTERN.test(value);
const text = (value) => (typeof value === 'string' ? value : '');

// The prior feed is untrusted input: anything other than a feed this script wrote stops the run.
function readFeed(bytes) {
  let feed;
  try {
    feed = JSON.parse(bytes.toString('utf8'));
  } catch {
    feed = null;
  }
  const current = Array.isArray(feed?.releases)
    ? feed.releases.find((release) => release?.version === feed.currentRelease)?.updateTo
    : undefined;
  if (!isVersion(feed?.currentRelease) || typeof current !== 'object' || current === null) {
    throw new Error(
      `${UPDATE_FEED_KEY} is not a figma-drop update feed. Fix or delete it by hand.`,
    );
  }
  return { feed, current };
}

function releaseHistory(prior, entry) {
  const carried = !prior
    ? []
    : Array.isArray(prior.feed.releaseHistory)
      ? prior.feed.releaseHistory
      : [prior.current];
  const older = carried
    .filter((item) => isVersion(item?.version) && compareVersions(item.version, entry.version) < 0)
    .toSorted((a, b) => compareVersions(b.version, a.version))
    .filter((item, index, sorted) => item.version !== sorted[index - 1]?.version);
  return [entry, ...older].slice(0, HISTORY_LIMIT).map(({ version, pub_date, notes }) => ({
    version,
    pub_date: text(pub_date),
    notes: text(notes),
  }));
}

// Squirrel.Mac reads only the release that matches `currentRelease`.
export function buildFeed(prior, entry) {
  return {
    currentRelease: entry.version,
    releases: [{ version: entry.version, updateTo: entry }],
    releaseNotes: entry.notes,
    releaseHistory: releaseHistory(prior, entry),
  };
}

// The zip key is write-once. Its bytes are read back and hashed, so a key never holds two zips.
async function putZipOnce(store, key, bytes) {
  const hash = sha256(bytes);
  const existing = await store.get(key);
  if (existing && sha256(existing) !== hash) {
    throw new Error(
      `${key} already holds a zip with SHA-256 ${sha256(existing)}, not ${hash}. A published zip never changes.`,
    );
  }
  if (existing) return;
  await store.put(key, bytes, {
    contentType: 'application/zip',
    cacheControl: ZIP_CACHE_CONTROL,
    metadata: { sha256: hash },
  });
  const stored = await store.get(key);
  if (!stored || sha256(stored) !== hash) {
    throw new Error(`${key} read back with another SHA-256 than the zip just uploaded.`);
  }
}

// Writes the zip first and the feed last, so the feed never names a zip that is not there.
// Returns one result word.
export async function publishUpdate({ store, version, baseUrl, zip, notes, now }) {
  const zipKey = updateZipKey(version);
  const entry = {
    version,
    name: `figma-drop ${version}`,
    notes,
    // Whole seconds, the only form Squirrel.Mac's date parser reads.
    pub_date: now.toISOString().replace(/\.\d{3}Z$/, 'Z'),
    url: `${baseUrl}/${zipKey}`,
    sha256: sha256(zip),
    size: zip.length,
  };
  const priorBytes = await store.get(UPDATE_FEED_KEY);
  const prior = priorBytes ? readFeed(priorBytes) : null;
  const order = prior ? compareVersions(version, prior.feed.currentRelease) : 1;
  if (order < 0) return 'skipped-older';
  if (order === 0) {
    // A rerun differs only in its date, and in its notes if someone edited them.
    const same = ['url', 'sha256', 'size'].every((key) => prior.current[key] === entry[key]);
    if (!same) {
      throw new Error(
        `The feed already offers ${version} with another zip: ${JSON.stringify(prior.current.url)}, SHA-256 ${JSON.stringify(prior.current.sha256)}.`,
      );
    }
  }
  await putZipOnce(store, zipKey, zip);
  if (order === 0) return 'already-published';
  const feed = Buffer.from(`${JSON.stringify(buildFeed(prior, entry), null, 2)}\n`);
  await store.put(UPDATE_FEED_KEY, feed, {
    contentType: 'application/json',
    cacheControl: FEED_CACHE_CONTROL,
  });
  const stored = await store.get(UPDATE_FEED_KEY);
  if (!stored?.equals(feed)) {
    throw new Error(`${UPDATE_FEED_KEY} read back with other bytes than the feed just uploaded.`);
  }
  return 'published';
}

// The zip must be the one SHA256SUMS.txt lists, which the upload job checked before the GitHub
// release got it. Its app must check this feed, or a user who updates to it never updates again.
export function readReleaseZip(artifactsDir, version, baseUrl) {
  const names = artifactNames(version, { kind: 'release' }, 'developer-id');
  const zip = readFileSync(join(artifactsDir, names.update));
  const listed = readFileSync(join(artifactsDir, names.checksums), 'utf8')
    .split('\n')
    .map((line) => /^([0-9a-f]{64}) {2}(.+)$/.exec(line))
    .find((match) => match?.[2] === names.update)?.[1];
  if (!listed) throw new Error(`${names.checksums} does not list ${names.update}.`);
  if (sha256(zip) !== listed) {
    throw new Error(
      `${names.update} has SHA-256 ${sha256(zip)}, but ${names.checksums} lists ${listed}.`,
    );
  }
  const bundled = execFileSync(
    'unzip',
    ['-p', join(artifactsDir, names.update), 'figma-drop.app/Contents/Resources/app/package.json'],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
  );
  const release = JSON.parse(bundled).figmaDropRelease;
  if (release?.channel !== UPDATE_CHANNEL || release?.updateUrl !== baseUrl) {
    throw new Error(
      `The app in ${names.update} has figmaDropRelease ${JSON.stringify(release)}, but this feed needs ${JSON.stringify({ channel: UPDATE_CHANNEL, updateUrl: baseUrl })}. Build the release with RELEASE_BASE_URL set to the feed's base URL.`,
    );
  }
  return zip;
}

// The AWS CLI moves object bytes through files, so each call gets a fresh one.
function withFile(use) {
  const dir = mkdtempSync(join(process.env.RUNNER_TEMP || tmpdir(), 'figma-drop-r2-'));
  try {
    return use(join(dir, 'object'));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// Cloudflare R2 through its S3 API and the AWS CLI, which reads AWS_ACCESS_KEY_ID and
// AWS_SECRET_ACCESS_KEY from the environment.
export function r2Store({ accountId, bucket }) {
  const endpoint = `https://${accountId}.r2.cloudflarestorage.com`;
  const aws = (...args) =>
    execFileSync('aws', ['--endpoint-url', endpoint, 's3api', ...args, '--bucket', bucket], {
      env: { ...process.env, AWS_DEFAULT_REGION: 'auto' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  return {
    async get(key) {
      return withFile((path) => {
        try {
          aws('get-object', '--key', key, path);
        } catch (error) {
          if (/\bNoSuchKey\b|\(404\)/.test(String(error.stderr))) return null;
          throw error;
        }
        return readFileSync(path);
      });
    },
    async put(key, bytes, { contentType, cacheControl, metadata }) {
      withFile((path) => {
        writeFileSync(path, bytes);
        const meta = Object.entries(metadata ?? {}).map(([name, value]) => `${name}=${value}`);
        aws(
          'put-object',
          '--key',
          key,
          '--body',
          path,
          '--content-type',
          contentType,
          '--cache-control',
          cacheControl,
          ...(meta.length > 0 ? ['--metadata', meta.join(',')] : []),
        );
      });
    },
  };
}

async function main() {
  const { tag, version, artifactsDir, notesFile } = parsePublishArgs(process.argv.slice(2));
  const config = readPublishConfig(process.env);
  if (!config) {
    console.error(`${CONFIG_VARIABLES.join(', ')} are not set, so ${tag} publishes no update.`);
    console.log('not-configured');
    return;
  }
  const zip = readReleaseZip(artifactsDir, version, config.baseUrl);
  const notes = stripInstallNotice(readFileSync(notesFile, 'utf8'));
  const result = await publishUpdate({
    store: r2Store(config),
    version,
    baseUrl: config.baseUrl,
    zip,
    notes,
    now: new Date(),
  });
  console.error(`${tag}: ${result}. Feed ${config.baseUrl}/${UPDATE_FEED_KEY}`);
  console.log(result);
}

if (import.meta.main) {
  try {
    await main();
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
