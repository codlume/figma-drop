import { describe, expect, it, vi } from 'vite-plus/test';

import {
  fetchFeedText,
  isNewer,
  parseFeed,
  readUpdateConfig,
  testUpdateConfig,
} from './update-source.ts';

const UPDATE_URL = 'https://downloads.figma-drop.codlume.com';
const release = (overrides: Record<string, unknown> = {}) => ({
  channel: 'stable',
  updateUrl: UPDATE_URL,
  ...overrides,
});
const packaged = (figmaDropRelease: unknown) => ({
  isPackaged: true,
  platform: 'darwin',
  arch: 'arm64',
  packageJson: { name: '@figma-drop/desktop', version: '0.3.0', figmaDropRelease },
});

describe('readUpdateConfig', () => {
  it('reads the feed address from a packaged Apple silicon build', () => {
    expect(readUpdateConfig(packaged(release()))).toEqual({
      updateUrl: UPDATE_URL,
      feedUrl: `${UPDATE_URL}/channels/stable/mac-arm64/releases.json`,
    });
  });

  it('keeps a path prefix', () => {
    const updateUrl = 'https://cdn.example.com/figma-drop';
    expect(readUpdateConfig(packaged(release({ updateUrl, channel: 'beta' })))).toEqual({
      updateUrl,
      feedUrl: `${updateUrl}/channels/beta/mac-arm64/releases.json`,
    });
  });

  it.each([
    ['plain http', 'http://downloads.figma-drop.codlume.com'],
    ['a trailing slash', `${UPDATE_URL}/`],
    ['a prefix with a trailing slash', `${UPDATE_URL}/prefix/`],
    ['a query', `${UPDATE_URL}?channel=beta`],
    ['an empty query', `${UPDATE_URL}?`],
    ['a fragment', `${UPDATE_URL}#top`],
    ['an empty fragment', `${UPDATE_URL}#`],
    ['a username', 'https://me@downloads.figma-drop.codlume.com'],
    ['a password', 'https://me:secret@downloads.figma-drop.codlume.com'],
    ['an upper-case host', 'https://Downloads.figma-drop.codlume.com'],
    ['the default port', 'https://downloads.figma-drop.codlume.com:443'],
    ['dot segments', `${UPDATE_URL}/a/../b`],
    ['a space', `${UPDATE_URL}/a b`],
    ['a backslash', `${UPDATE_URL}\\prefix`],
    ['not a URL', 'downloads.figma-drop.codlume.com'],
    ['an empty string', ''],
    ['a number', 443],
    ['nothing', undefined],
  ])('turns updates off for an update URL with %s', (_label, updateUrl) => {
    expect(readUpdateConfig(packaged(release({ updateUrl })))).toBeNull();
  });

  it.each([['Stable'], ['beta1'], ['st-able'], [''], [' stable'], [7], [undefined]])(
    'turns updates off for the channel %j',
    (channel) => {
      expect(readUpdateConfig(packaged(release({ channel })))).toBeNull();
    },
  );

  it.each([[undefined], [null], ['stable'], [[]], [{}]])(
    'turns updates off when the release metadata is %j',
    (metadata) => {
      expect(readUpdateConfig(packaged(metadata))).toBeNull();
    },
  );

  it.each([[null], ['{}'], [[]]])('turns updates off when package.json is %j', (packageJson) => {
    expect(readUpdateConfig({ ...packaged(release()), packageJson })).toBeNull();
  });

  it.each([
    ['an unpackaged build', { isPackaged: false }],
    ['Windows', { platform: 'win32' }],
    ['Linux', { platform: 'linux' }],
    ['an Intel Mac', { arch: 'x64' }],
  ])('turns updates off on %s, even with valid metadata', (_label, overrides) => {
    expect(readUpdateConfig({ ...packaged(release()), ...overrides })).toBeNull();
  });
});

describe('testUpdateConfig', () => {
  it('accepts a mock feed on the loopback address', () => {
    expect(testUpdateConfig('http://127.0.0.1:8123')).toEqual({
      updateUrl: 'http://127.0.0.1:8123',
      feedUrl: 'http://127.0.0.1:8123/channels/stable/mac-arm64/releases.json',
    });
  });

  it.each([
    ['https://127.0.0.1:8123'],
    ['http://localhost:8123'],
    ['http://127.0.0.1'],
    ['http://10.0.0.1:8123'],
    ['http://127.0.0.1:8123/'],
    ['http://downloads.figma-drop.codlume.com:80'],
  ])('refuses %s', (url) => {
    expect(testUpdateConfig(url)).toBeNull();
  });
});

describe('isNewer', () => {
  it.each([
    ['0.3.1', '0.3.0', true],
    ['0.4.0', '0.3.9', true],
    ['1.0.0', '0.99.99', true],
    ['0.10.0', '0.9.0', true],
    ['0.3.0', '0.3.0', false],
    ['0.2.9', '0.3.0', false],
    ['0.9.0', '0.10.0', false],
    ['0.4.0-beta.1', '0.3.0', false],
    ['0.4.0', 'v0.3.0', false],
  ])('%s is newer than %s: %s', (candidate, current, newer) => {
    expect(isNewer(candidate, current)).toBe(newer);
  });
});

const zipUrl = (version: string) =>
  `${UPDATE_URL}/releases/${version}/mac-arm64/figma-drop-${version}-mac-arm64.zip`;

const updateTo = (version: string, overrides: Record<string, unknown> = {}) => ({
  version,
  name: `figma-drop ${version}`,
  notes: `* Fixes for ${version}`,
  pub_date: '2026-12-01T10:00:00.000Z',
  url: zipUrl(version),
  sha256: 'b'.repeat(64),
  size: 4096,
  ...overrides,
});

const feedWith = (fields: Record<string, unknown>) =>
  JSON.stringify({
    currentRelease: '0.4.0',
    releases: [{ version: '0.4.0', updateTo: updateTo('0.4.0') }],
    releaseNotes: '* Fixes for 0.4.0',
    releaseHistory: [],
    ...fields,
  });

const withUpdateTo = (overrides: Record<string, unknown>) =>
  feedWith({ releases: [{ version: '0.4.0', updateTo: updateTo('0.4.0', overrides) }] });

describe('parseFeed', () => {
  it('reads the release the feed names as current', () => {
    expect(parseFeed(feedWith({}), UPDATE_URL)).toEqual({
      version: '0.4.0',
      name: 'figma-drop 0.4.0',
      notes: '* Fixes for 0.4.0',
      pubDate: '2026-12-01T10:00:00.000Z',
    });
  });

  it('picks the current entry, not the first one', () => {
    const releases = [
      { version: '0.3.0', updateTo: updateTo('0.3.0') },
      { version: '0.4.0', updateTo: updateTo('0.4.0') },
    ];
    expect(parseFeed(feedWith({ releases }), UPDATE_URL)).toMatchObject({ version: '0.4.0' });
  });

  it('accepts a release with no name, notes, or date', () => {
    const feed = withUpdateTo({ name: undefined, notes: '  ', pub_date: 42 });
    expect(parseFeed(feed, UPDATE_URL)).toEqual({
      version: '0.4.0',
      name: null,
      notes: null,
      pubDate: null,
    });
  });

  it('accepts a zip under an update URL with a path prefix', () => {
    const prefix = 'https://cdn.example.com/figma-drop';
    const feed = withUpdateTo({ url: `${prefix}/releases/0.4.0/mac-arm64/x.zip` });
    expect(parseFeed(feed, prefix)).toMatchObject({ version: '0.4.0' });
  });

  it.each([
    ['not JSON', '<html>'],
    ['JSON null', 'null'],
    ['an array', '[]'],
    ['a string', '"0.4.0"'],
    ['no current release', feedWith({ currentRelease: undefined })],
    ['a v-prefixed version', feedWith({ currentRelease: 'v0.4.0' })],
    ['a two-part version', feedWith({ currentRelease: '0.4' })],
    ['a prerelease version', feedWith({ currentRelease: '0.4.0-beta.1' })],
    ['a padded version', feedWith({ currentRelease: ' 0.4.0' })],
    ['a numeric version', feedWith({ currentRelease: 4 })],
    ['releases that are not a list', feedWith({ releases: { '0.4.0': {} } })],
    ['no entry for the current release', feedWith({ releases: [] })],
    ['an entry with no updateTo', feedWith({ releases: [{ version: '0.4.0' }] })],
    ['a non-record entry', feedWith({ releases: ['0.4.0'] })],
    ['a missing zip URL', withUpdateTo({ url: undefined })],
    ['a zip on another host', withUpdateTo({ url: 'https://evil.example/releases/0.4.0/x.zip' })],
    [
      'a zip on a look-alike host',
      withUpdateTo({ url: 'https://downloads.figma-drop.codlume.com.evil.example/releases/x.zip' }),
    ],
    ['a zip over http', withUpdateTo({ url: zipUrl('0.4.0').replace('https:', 'http:') })],
    ['a zip outside /releases/', withUpdateTo({ url: `${UPDATE_URL}/channels/stable/x.zip` })],
    ['a zip that climbs out', withUpdateTo({ url: `${UPDATE_URL}/releases/../secrets.zip` })],
    ['a zip with an encoded climb', withUpdateTo({ url: `${UPDATE_URL}/releases/%2e%2e/x.zip` })],
  ])('rejects a feed with %s', (_label, text) => {
    expect(parseFeed(text, UPDATE_URL)).toBeNull();
  });
});

describe('fetchFeedText', () => {
  it('asks for a fresh copy and returns the body', async () => {
    const fetch = vi.fn(async () => new Response(feedWith({})));
    expect(await fetchFeedText(fetch, 'https://feed.test/releases.json')).toBe(feedWith({}));
    expect(fetch).toHaveBeenCalledWith('https://feed.test/releases.json', {
      cache: 'no-store',
      signal: expect.any(AbortSignal),
    });
  });

  it('rejects an error answer', async () => {
    const answer = fetchFeedText(
      async () => new Response('nope', { status: 500 }),
      'https://feed.test/',
    );
    await expect(answer).rejects.toThrow('HTTP 500');
  });

  it('reads an oversized body as nothing, even when it holds a valid feed', async () => {
    const padded = `${feedWith({})}${' '.repeat(2 * 1024 * 1024)}`;
    expect(parseFeed(padded, UPDATE_URL)).not.toBeNull();
    const text = await fetchFeedText(async () => new Response(padded), 'https://feed.test/');
    expect(parseFeed(text, UPDATE_URL)).toBeNull();
  });
});
