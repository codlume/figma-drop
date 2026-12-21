import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  compareVersions,
  HISTORY_LIMIT,
  parsePublishArgs,
  publishUpdate,
  readPublishConfig,
  readReleaseZip,
  stripInstallNotice,
} from './release-publish.mjs';

const script = fileURLToPath(new URL('release-publish.mjs', import.meta.url));
const baseUrl = 'https://downloads.example.test';
const FEED = 'channels/stable/mac-arm64/releases.json';
const zipKey = (version) => `releases/${version}/mac-arm64/figma-drop-${version}-mac-arm64.zip`;
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const zipOf = (version, marker = version) => Buffer.from(`zip of figma-drop ${marker}`);
const day = (n) => new Date(Date.UTC(2026, 11, n));

const scratch = mkdtempSync(join(tmpdir(), 'figma-drop-publish-test-'));
after(() => rmSync(scratch, { recursive: true, force: true }));

// An in-memory R2. `readBack` can change what a get returns right after a put.
function memoryStore({ readBack } = {}) {
  const objects = new Map();
  const puts = [];
  let lastPut = null;
  return {
    objects,
    puts,
    async get(key) {
      const bytes = objects.get(key) ?? null;
      if (readBack && key === lastPut) {
        lastPut = null;
        return readBack(key, bytes);
      }
      return bytes;
    },
    async put(key, bytes, options) {
      objects.set(key, Buffer.from(bytes));
      puts.push({ key, options });
      lastPut = key;
    },
  };
}

const publish = (store, version, { notes = `Notes for ${version}`, now = day(1), zip } = {}) =>
  publishUpdate({ store, version, baseUrl, zip: zip ?? zipOf(version), notes, now });
const feedOf = (store) => JSON.parse(store.objects.get(FEED).toString());

test('publishes the zip, then a feed that offers it', async () => {
  const store = memoryStore();
  const zip = zipOf('0.4.0');
  assert.equal(await publish(store, '0.4.0', { now: day(2) }), 'published');
  assert.deepEqual(
    store.puts.map(({ key }) => key),
    [zipKey('0.4.0'), FEED],
    'the feed goes last',
  );
  assert.deepEqual(store.puts[0].options, {
    contentType: 'application/zip',
    cacheControl: 'public, max-age=31536000, immutable',
    metadata: { sha256: sha256(zip) },
  });
  assert.deepEqual(store.puts[1].options, {
    contentType: 'application/json',
    cacheControl: 'no-store',
  });
  assert.ok(store.objects.get(zipKey('0.4.0')).equals(zip));
  const entry = {
    version: '0.4.0',
    name: 'figma-drop 0.4.0',
    notes: 'Notes for 0.4.0',
    pub_date: '2026-12-02T00:00:00.000Z',
    url: `${baseUrl}/${zipKey('0.4.0')}`,
    sha256: sha256(zip),
    size: zip.length,
  };
  assert.deepEqual(feedOf(store), {
    currentRelease: '0.4.0',
    releases: [{ version: '0.4.0', updateTo: entry }],
    releaseNotes: 'Notes for 0.4.0',
    releaseHistory: [
      { version: '0.4.0', pub_date: '2026-12-02T00:00:00.000Z', notes: 'Notes for 0.4.0' },
    ],
  });
});

test('a rerun of the same release is already published and writes nothing', async () => {
  const store = memoryStore();
  await publish(store, '0.4.0');
  const feed = store.objects.get(FEED);
  const puts = store.puts.length;
  const rerun = await publish(store, '0.4.0', { notes: 'Edited after release', now: day(9) });
  assert.equal(rerun, 'already-published');
  assert.equal(store.puts.length, puts);
  assert.equal(store.objects.get(FEED), feed);
});

test('an older release leaves the feed and the bucket alone', async () => {
  const store = memoryStore();
  await publish(store, '0.4.0');
  const puts = store.puts.length;
  for (const older of ['0.3.9', '0.3.10', '0.0.1']) {
    assert.equal(await publish(store, older), 'skipped-older', older);
  }
  assert.equal(store.puts.length, puts);
  assert.equal(feedOf(store).currentRelease, '0.4.0');
});

test('compareVersions orders by number, not by text', () => {
  assert.equal(compareVersions('0.10.0', '0.9.9'), 1);
  assert.equal(compareVersions('1.0.0', '1.0.0'), 0);
  assert.equal(compareVersions('0.3.9', '0.3.10'), -1);
  assert.throws(() => compareVersions('1.0', '1.0.0'), /not an X\.Y\.Z version/);
});

test('a zip key that holds other bytes fails, and no feed is written', async () => {
  const store = memoryStore();
  store.objects.set(zipKey('0.4.0'), zipOf('0.4.0', 'another build'));
  await assert.rejects(publish(store, '0.4.0'), /already holds a zip with SHA-256 .*never changes/);
  assert.equal(store.objects.has(FEED), false);
  assert.deepEqual(store.puts, []);
});

test('a zip left by a run that stopped before the feed is reused', async () => {
  const store = memoryStore();
  store.objects.set(zipKey('0.4.0'), zipOf('0.4.0'));
  assert.equal(await publish(store, '0.4.0'), 'published');
  assert.deepEqual(
    store.puts.map(({ key }) => key),
    [FEED],
  );
});

test('the feed for the same version with another zip fails instead of rewriting it', async () => {
  const store = memoryStore();
  await publish(store, '0.4.0');
  const feed = store.objects.get(FEED);
  await assert.rejects(
    publish(store, '0.4.0', { zip: zipOf('0.4.0', 'rebuilt') }),
    /already offers 0\.4\.0 with another zip/,
  );
  assert.equal(store.objects.get(FEED), feed);
});

test('a zip that reads back changed fails before the feed is written', async () => {
  const store = memoryStore({ readBack: () => Buffer.from('truncated') });
  await assert.rejects(publish(store, '0.4.0'), /read back with another SHA-256/);
  assert.equal(store.objects.has(FEED), false);
});

test('a feed that reads back changed fails', async () => {
  const store = memoryStore({
    readBack: (key, bytes) => (key === FEED ? Buffer.from('{}') : bytes),
  });
  await assert.rejects(publish(store, '0.4.0'), /read back with other bytes/);
});

test('a prior feed this script did not write stops the run', async () => {
  for (const prior of ['not json', '{}', '{"currentRelease":"0.4.0","releases":[]}']) {
    const store = memoryStore();
    store.objects.set(FEED, Buffer.from(prior));
    await assert.rejects(publish(store, '0.5.0'), /is not a figma-drop update feed/, prior);
    assert.deepEqual(store.puts, [], prior);
  }
});

test('history carries forward, newest first, capped at ten', async () => {
  const store = memoryStore();
  const versions = Array.from({ length: 12 }, (_, i) => `0.${i + 1}.0`);
  for (const [i, version] of versions.entries()) {
    assert.equal(await publish(store, version, { now: day(i + 1) }), 'published');
  }
  const feed = feedOf(store);
  assert.equal(feed.currentRelease, '0.12.0');
  assert.deepEqual(
    feed.releases.map(({ version }) => version),
    ['0.12.0'],
    'releases holds only the current entry',
  );
  assert.equal(HISTORY_LIMIT, 10);
  assert.deepEqual(
    feed.releaseHistory.map(({ version }) => version),
    versions.toReversed().slice(0, 10),
  );
  assert.deepEqual(feed.releaseHistory[3], {
    version: '0.9.0',
    pub_date: '2026-12-09T00:00:00.000Z',
    notes: 'Notes for 0.9.0',
  });
});

test('history starts from the current release of a feed that has none', async () => {
  const store = memoryStore();
  await publish(store, '0.4.0', { now: day(4) });
  const legacy = feedOf(store);
  delete legacy.releaseHistory;
  store.objects.set(FEED, Buffer.from(JSON.stringify(legacy)));
  await publish(store, '0.5.0', { now: day(5) });
  assert.deepEqual(feedOf(store).releaseHistory, [
    { version: '0.5.0', pub_date: '2026-12-05T00:00:00.000Z', notes: 'Notes for 0.5.0' },
    { version: '0.4.0', pub_date: '2026-12-04T00:00:00.000Z', notes: 'Notes for 0.4.0' },
  ]);
});

test('stripInstallNotice drops the install notice and everything after it', () => {
  const changelog = '## [0.4.0](https://example.test) (2026-12-21)\n\n### Features\n\n* updates';
  const notice = '\n\n<!-- figma-drop-install-notice -->\n## Install\n\nOpen the DMG.\n';
  assert.equal(stripInstallNotice(changelog + notice), changelog);
  assert.equal(
    stripInstallNotice((changelog + notice).replaceAll('\n', '\r\n')),
    changelog.replaceAll('\n', '\r\n'),
  );
  assert.equal(stripInstallNotice(`${changelog}\n`), changelog);
  const inline = '* a fix <!-- figma-drop-install-notice --> (#99)';
  assert.equal(stripInstallNotice(inline), inline, 'a marker inside a line is not the notice');
  assert.equal(stripInstallNotice(notice), '');
});

const configured = {
  RELEASE_BASE_URL: 'https://downloads.example.test/',
  R2_ACCOUNT_ID: '0123456789abcdef0123456789abcdef',
  R2_BUCKET: 'figma-drop-releases',
  AWS_ACCESS_KEY_ID: 'key-id',
  AWS_SECRET_ACCESS_KEY: 'secret',
};

test('readPublishConfig is null when no publish variable is set', () => {
  assert.equal(readPublishConfig({}), null);
  assert.equal(readPublishConfig({ RELEASE_BASE_URL: '', R2_ACCOUNT_ID: '', R2_BUCKET: '' }), null);
  assert.equal(readPublishConfig({ AWS_ACCESS_KEY_ID: 'id', AWS_SECRET_ACCESS_KEY: 's' }), null);
});

test('readPublishConfig names each missing variable of a partial setup', () => {
  for (const [env, missing] of [
    [
      { RELEASE_BASE_URL: baseUrl },
      'R2_ACCOUNT_ID, R2_BUCKET, AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY',
    ],
    [{ ...configured, R2_BUCKET: '' }, 'R2_BUCKET'],
    [{ ...configured, AWS_SECRET_ACCESS_KEY: undefined }, 'AWS_SECRET_ACCESS_KEY'],
  ]) {
    assert.throws(() => readPublishConfig(env), new RegExp(`Missing or empty: ${missing}\\.`));
  }
});

test('readPublishConfig validates the URL, the account id, and the bucket', () => {
  assert.deepEqual(readPublishConfig(configured), {
    baseUrl,
    accountId: configured.R2_ACCOUNT_ID,
    bucket: configured.R2_BUCKET,
  });
  for (const [change, error] of [
    [{ RELEASE_BASE_URL: 'http://downloads.example.test' }, /must be an https URL/],
    [{ RELEASE_BASE_URL: 'https://downloads.example.test/?v=1' }, /must be an https URL/],
    [{ R2_ACCOUNT_ID: 'evil.example.test/x' }, /R2_ACCOUNT_ID .* is not an account id/],
    [{ R2_BUCKET: 'Bucket_Name' }, /R2_BUCKET .* is not an R2 bucket name/],
  ]) {
    assert.throws(() => readPublishConfig({ ...configured, ...change }), error);
  }
});

test('parsePublishArgs takes a vX.Y.Z tag, the artifacts folder, and the notes file', () => {
  const argv = ['--tag', 'v0.4.0', '--artifacts', 'release-artifacts', '--notes-file', 'n.md'];
  assert.deepEqual(parsePublishArgs(argv), {
    tag: 'v0.4.0',
    version: '0.4.0',
    artifactsDir: 'release-artifacts',
    notesFile: 'n.md',
  });
  for (const bad of [
    [],
    argv.slice(0, 4),
    ['--tag', '0.4.0', ...argv.slice(2)],
    ['--tag', 'v0.4', ...argv.slice(2)],
    [...argv, '--channel', 'beta'],
  ]) {
    assert.throws(() => parsePublishArgs(bad), /Usage:/, JSON.stringify(bad));
  }
});

// A release artifact folder whose zip holds the app's package.json, with `release` as its
// figmaDropRelease.
function artifactsDir(name, version, { release = feedRelease, listed = 'zip' } = {}) {
  const dir = join(scratch, name);
  const appPackage = join(dir, 'stage/figma-drop.app/Contents/Resources/app/package.json');
  mkdirSync(join(appPackage, '..'), { recursive: true });
  writeFileSync(appPackage, JSON.stringify({ version, figmaDropRelease: release }));
  const zipName = `figma-drop-${version}-mac-arm64.zip`;
  execFileSync('zip', ['-qrX', join('..', zipName), 'figma-drop.app'], { cwd: join(dir, 'stage') });
  const zip = readFileSync(join(dir, zipName));
  const sums = {
    zip: `${sha256(zip)}  ${zipName}\n`,
    other: `${sha256('x')}  ${zipName}\n`,
    none: '',
  };
  writeFileSync(join(dir, 'SHA256SUMS.txt'), sums[listed]);
  return { dir, zip };
}
const feedRelease = { channel: 'stable', updateUrl: baseUrl };

test('readReleaseZip returns the zip only when SHA256SUMS.txt lists its bytes', () => {
  const good = artifactsDir('sums-good', '0.4.0');
  assert.ok(readReleaseZip(good.dir, '0.4.0', baseUrl).equals(good.zip));
  assert.throws(
    () =>
      readReleaseZip(artifactsDir('sums-bad', '0.4.0', { listed: 'other' }).dir, '0.4.0', baseUrl),
    /has SHA-256 .* but SHA256SUMS\.txt lists/,
  );
  assert.throws(
    () =>
      readReleaseZip(
        artifactsDir('sums-missing', '0.4.0', { listed: 'none' }).dir,
        '0.4.0',
        baseUrl,
      ),
    /SHA256SUMS\.txt does not list figma-drop-0\.4\.0-mac-arm64\.zip/,
  );
});

test('readReleaseZip refuses an app that would not check this feed after updating', () => {
  for (const [name, release] of [
    ['no-feed', null],
    ['other-feed', { channel: 'stable', updateUrl: 'https://other.example.test' }],
    ['other-channel', { channel: 'beta', updateUrl: baseUrl }],
  ]) {
    const { dir } = artifactsDir(`metadata-${name}`, '0.4.0', { release });
    assert.throws(
      () => readReleaseZip(dir, '0.4.0', baseUrl),
      /has figmaDropRelease .* but this feed needs/,
      name,
    );
  }
});

// A stand-in for the AWS CLI that keeps objects in a folder and logs each put-object call.
const fakeBin = join(scratch, 'bin');
const fakeBucket = join(scratch, 'r2');
mkdirSync(fakeBin);
writeFileSync(
  join(fakeBin, 'aws'),
  `#!/usr/bin/env node
const { copyFileSync, existsSync, mkdirSync, appendFileSync } = require('node:fs');
const { dirname, join } = require('node:path');
const args = process.argv.slice(2);
const flag = (name) => args[args.indexOf(name) + 1];
const object = join(${JSON.stringify(fakeBucket)}, flag('--bucket'), flag('--key'));
if (args.includes('get-object')) {
  if (!existsSync(object)) {
    process.stderr.write('An error occurred (NoSuchKey) when calling the GetObject operation: The specified key does not exist.\\n');
    process.exit(254);
  }
  copyFileSync(object, args.at(-3));
} else if (args.includes('put-object')) {
  mkdirSync(dirname(object), { recursive: true });
  copyFileSync(flag('--body'), object);
  appendFileSync(${JSON.stringify(join(scratch, 'aws-puts.jsonl'))}, JSON.stringify({ args, region: process.env.AWS_DEFAULT_REGION }) + '\\n');
} else process.exit(2);
`,
);
chmodSync(join(fakeBin, 'aws'), 0o755);

const flags = (args, ...names) => names.map((name) => args[args.indexOf(name) + 1]);

function runScript(env, version = '0.4.0', dir = artifactsDir(`cli-${version}`, version).dir) {
  const notes = join(scratch, `notes-${version}.md`);
  writeFileSync(notes, `Notes for ${version}\n\n<!-- figma-drop-install-notice -->\n## Install\n`);
  const clean = Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !(name in configured)),
  );
  return spawnSync(
    process.execPath,
    [script, '--tag', `v${version}`, '--artifacts', dir, '--notes-file', notes],
    { encoding: 'utf8', env: { ...clean, PATH: `${fakeBin}:${process.env.PATH}`, ...env } },
  );
}

test('the script reports not-configured and exits 0 without the publish variables', () => {
  const run = runScript({});
  assert.equal(run.status, 0, run.stderr);
  assert.equal(run.stdout, 'not-configured\n');
});

test('the script fails on a partial setup and names what is missing', () => {
  const run = runScript({ RELEASE_BASE_URL: baseUrl, R2_BUCKET: 'figma-drop-releases' }, '0.4.1');
  assert.equal(run.status, 1);
  assert.match(run.stderr, /Missing or empty: R2_ACCOUNT_ID, AWS_ACCESS_KEY_ID/);
  assert.equal(run.stdout, '');
});

test('the script publishes through the AWS CLI, and a rerun is already published', () => {
  const { dir, zip } = artifactsDir('cli-r2', '0.5.0');
  const first = runScript(configured, '0.5.0', dir);
  assert.equal(first.status, 0, first.stderr);
  assert.equal(first.stdout, 'published\n');
  const bucket = join(fakeBucket, configured.R2_BUCKET);
  const feed = JSON.parse(readFileSync(join(bucket, FEED), 'utf8'));
  assert.equal(feed.releaseNotes, 'Notes for 0.5.0');
  assert.equal(feed.releases[0].updateTo.url, `${baseUrl}/${zipKey('0.5.0')}`);
  assert.ok(readFileSync(join(bucket, zipKey('0.5.0'))).equals(zip));
  const puts = readFileSync(join(scratch, 'aws-puts.jsonl'), 'utf8')
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line));
  const endpoint = `https://${configured.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`;
  for (const { args, region } of puts) {
    assert.deepEqual(args.slice(0, 3), ['--endpoint-url', endpoint, 's3api']);
    assert.equal(region, 'auto');
  }
  assert.deepEqual(
    puts.map(({ args }) => flags(args, '--key', '--content-type', '--cache-control')),
    [
      [zipKey('0.5.0'), 'application/zip', 'public, max-age=31536000, immutable'],
      [FEED, 'application/json', 'no-store'],
    ],
  );
  assert.equal(flags(puts[0].args, '--metadata')[0], `sha256=${sha256(zip)}`);

  const rerun = runScript(configured, '0.5.0', dir);
  assert.equal(rerun.status, 0, rerun.stderr);
  assert.equal(rerun.stdout, 'already-published\n');
});
