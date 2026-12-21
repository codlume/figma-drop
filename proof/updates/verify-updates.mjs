// Drives the dev app in test mode against a mock update feed on 127.0.0.1. Real Squirrel never runs
// here: test mode swaps in a stand-in that downloads and checks the zip, then quits through the
// app's real quit path. Run from the repo root: node proof/updates/verify-updates.mjs
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

import {
  App,
  assert,
  clickAt,
  createLog,
  desktopDir,
  freePort,
  launchApp,
  refusesConnection,
  repoDir,
  stopTracked,
  waitUntil,
} from '../shell/driver.mjs';

const STARTUP_CHECK_MS = 15_000;
const QUIT_DEADLINE_MS = 6_000;
const proofDir = join(repoDir, 'proof/updates');
const log = createLog();
const appOutput = [];
App.log = (line) => appOutput.push(line);

const currentVersion = JSON.parse(readFileSync(join(desktopDir, 'package.json'), 'utf8')).version;
const [major, minor] = currentVersion.split('.').map(Number);
const nextVersion = `${major}.${minor + 1}.0`;
// Synthetic bytes, not an app: the stand-in checks size and SHA-256 and installs nothing.
const zip = Buffer.from(`synthetic figma-drop ${nextVersion} update\n`.repeat(4096));
const zipSha256 = createHash('sha256').update(zip).digest('hex');

// One mock serves both runs. `mode` decides what the feed answers.
const mock = { mode: 'ok', feedDelayMs: 0, zipDelayMs: 0, requests: [] };
let launchedAt = 0;

function feedFor(base) {
  const zipUrl = `${base}/releases/${nextVersion}/mac-arm64/figma-drop-${nextVersion}-mac-arm64.zip`;
  const notes = `### Features\n\n* **synthetic:** an update that exists only in this proof ([#1](https://example.invalid/1))`;
  return {
    currentRelease: nextVersion,
    releases: [
      {
        version: nextVersion,
        updateTo: {
          version: nextVersion,
          name: `figma-drop ${nextVersion}`,
          notes,
          pub_date: '2026-12-21T09:00:00.000Z',
          url: zipUrl,
          sha256: zipSha256,
          size: zip.byteLength,
        },
      },
    ],
    releaseNotes: notes,
    releaseHistory: [{ version: nextVersion, pub_date: '2026-12-21T09:00:00.000Z', notes }],
  };
}

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function startMock() {
  const server = createServer(async (request, response) => {
    const { pathname } = new URL(request.url, 'http://127.0.0.1');
    mock.requests.push({ at: Date.now() - launchedAt, method: request.method, pathname });
    if (pathname === '/channels/stable/mac-arm64/releases.json') {
      await delay(mock.feedDelayMs);
      if (mock.mode === 'error') {
        response.writeHead(500).end('synthetic outage');
        return;
      }
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end(JSON.stringify(feedFor(base)));
      return;
    }
    if (pathname === `/releases/${nextVersion}/mac-arm64/figma-drop-${nextVersion}-mac-arm64.zip`) {
      await delay(mock.zipDelayMs);
      response.writeHead(200, { 'content-type': 'application/zip' }).end(zip);
      return;
    }
    response.writeHead(404).end();
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  return { server, base };
}

async function step(label, run) {
  await run();
  log.write(`PASS ${label}`);
}

const screenshot = async (page, name) => {
  const { data } = await page.call('Page.captureScreenshot', { format: 'png' });
  await writeFile(join(proofDir, name), Buffer.from(data, 'base64'));
  log.write(`saved proof/updates/${name}`);
};

const setScheme = (page, value) =>
  page.call('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-color-scheme', value }],
  });

const bannerText = (page) =>
  page.evaluate(
    `document.querySelector('[role=status][aria-label=Update]')?.innerText.trim() ?? null`,
  );

async function waitForBanner(page, text) {
  return waitUntil(async () => {
    const shown = await bannerText(page);
    return shown?.includes(text) && shown;
  }, `the update banner to say "${text}"`);
}

// Clicks the centre of an element the way a pointer does, so React's own handlers run.
async function clickElement(page, find, label) {
  const point = await page.evaluate(`(() => {
    const element = ${find};
    if (!element) return null;
    const box = element.getBoundingClientRect();
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  })()`);
  assert(point, label);
  await clickAt(page, point);
}

const clickButton = (page, name, scope = 'document') =>
  clickElement(
    page,
    `[...${scope}.querySelectorAll('button')].find((b) => b.textContent.trim() === ${JSON.stringify(name)})`,
    `a "${name}" button`,
  );

const trayItems = async (app) =>
  (await app.hook('tray()')).items.map(({ id, label, type, enabled }) =>
    type === 'separator' ? '---' : `${id}: ${label}${enabled ? '' : ' (disabled)'}`,
  );

async function logTray(app, state) {
  log.write(`tray while ${state}:`);
  for (const item of await trayItems(app)) log.write(`  ${item}`);
}

const updateItem = async (app) =>
  (await app.hook('tray()')).items.find(({ id }) => id === 'updates');

async function waitForUpdateState(app, state, timeoutMs = 15_000) {
  return waitUntil(
    async () => {
      const status = await app.hook('updateStatus()');
      return status.state === state && status;
    },
    `update state ${state}`,
    timeoutMs,
  );
}

async function launch(base) {
  const scratch = await mkdtemp(join(tmpdir(), 'figma-drop-updates-'));
  const port = await freePort();
  launchedAt = Date.now();
  const app = launchApp({
    userData: join(scratch, 'user-data'),
    library: join(scratch, 'library'),
    port,
    env: { FIGMA_DROP_TEST_UPDATE_URL: base },
  });
  const page = await app.page();
  const errors = await page.collectErrors();
  await app.waitForHooks();
  await waitUntil(async () => {
    const status = await app.hook('receiverStatus()');
    return status.state === 'listening' && status.port === port;
  }, 'the receiver listening on the test port');
  await setScheme(page, 'light');
  return { app, page, port, errors };
}

const receiverListening = async (app, port) => {
  const status = await app.hook('receiverStatus()');
  return status.state === 'listening' && status.port === port;
};

const feedRequests = () => mock.requests.filter((r) => r.pathname.endsWith('/releases.json'));
const zipRequests = () => mock.requests.filter((r) => r.pathname.endsWith('.zip'));

async function exitsAndFreesPort(app, port, label) {
  const exit = await app.exitWithin(QUIT_DEADLINE_MS);
  assert(
    exit !== null && exit.code === 0 && exit.signal === null,
    `${label}: clean exit, got ${JSON.stringify(exit)}`,
  );
  assert(await refusesConnection('127.0.0.1', port), `${label}: 127.0.0.1:${port} refuses`);
  assert(await refusesConnection('::1', port), `${label}: [::1]:${port} refuses`);
  log.write(`  exit ${JSON.stringify(exit)}; port ${port} refuses on 127.0.0.1 and ::1`);
}

async function availableThenInstall(base) {
  log.write('');
  log.write(`run 1: the feed offers ${nextVersion} to the running ${currentVersion}`);
  mock.mode = 'ok';
  mock.requests.length = 0;
  mock.zipDelayMs = 1_500;
  const { app, page, port, errors } = await launch(base);

  await step('starts idle with a Check for Updates item and no request to the feed', async () => {
    assert((await app.hook('updateStatus()')).state === 'idle', 'idle at launch');
    assert(feedRequests().length === 0, 'no feed request yet');
    await logTray(app, 'idle');
  });

  let available;
  await step(
    `the startup check runs once, ${STARTUP_CHECK_MS / 1000} s in, and finds the update`,
    async () => {
      available = await waitForUpdateState(app, 'available', STARTUP_CHECK_MS + 15_000);
      const [first, ...rest] = feedRequests();
      assert(first && rest.length === 0, `one feed request, got ${feedRequests().length}`);
      assert(first.at >= STARTUP_CHECK_MS, `first feed request at ${first.at} ms`);
      log.write(`  first feed request ${first.at} ms after launch`);
      assert(available.release.version === nextVersion, JSON.stringify(available));
    },
  );

  await step('checking downloads nothing', async () => {
    assert(zipRequests().length === 0, `zip requests ${zipRequests().length}`);
  });

  await step('the tray and the banner both offer the update', async () => {
    assert((await updateItem(app)).label === `Update ${nextVersion} Available…`, 'tray label');
    await logTray(app, 'available');
    const text = await waitForBanner(page, `figma-drop ${nextVersion} is available.`);
    log.write(`  banner: ${JSON.stringify(text)}`);
  });

  await step('the receiver keeps listening through the check', async () => {
    assert(await receiverListening(app, port), 'receiver still listening');
    assert((await app.listeningPorts()).includes(port), 'the app still holds the test port');
  });

  await step('the notes open from the banner and read as plain text, with no link', async () => {
    await clickElement(
      page,
      `document.querySelector('[role=status][aria-label=Update] summary')`,
      "the What's new summary",
    );
    await waitUntil(
      () =>
        page.evaluate(`document.querySelector('[role=status][aria-label=Update] details').open`),
      'the notes open',
    );
    const notes = await page.evaluate(
      `document.querySelector('[role=status][aria-label=Update] details p').innerText`,
    );
    assert(!notes.includes('](') && !notes.includes('**'), `notes ${JSON.stringify(notes)}`);
    const links = await page.evaluate(`document.querySelectorAll('a').length`);
    assert(links === 0, `links ${links}`);
    log.write(`  notes: ${JSON.stringify(notes)}`);
  });
  await screenshot(page, 'available-light.png');
  await setScheme(page, 'dark');
  await screenshot(page, 'available-dark.png');
  await setScheme(page, 'light');

  await step('Later hides the banner, and the tray item brings it back', async () => {
    await clickButton(page, 'Later');
    await waitUntil(async () => (await bannerText(page)) === null, 'the banner hidden');
    await app.hook(`clickTray('updates')`);
    await waitForBanner(page, `figma-drop ${nextVersion} is available.`);
    assert((await app.hook('updateStatus()')).state === 'available', 'still available');
  });

  await step(
    'Download fetches the zip the feed names, and the tray shows the progress',
    async () => {
      await clickButton(page, 'Download');
      await waitForUpdateState(app, 'downloading');
      assert(
        (await updateItem(app)).label === `Downloading Update ${nextVersion}…`,
        'tray downloading label',
      );
      await logTray(app, 'downloading');
      await waitForBanner(page, `Downloading figma-drop ${nextVersion}…`);
      await waitForUpdateState(app, 'ready');
      assert(zipRequests().length === 1, `one zip request, got ${zipRequests().length}`);
    },
  );

  await step('ready offers a restart in the tray and the banner', async () => {
    assert(
      (await updateItem(app)).label === `Restart to Install Update ${nextVersion}…`,
      'tray ready label',
    );
    await logTray(app, 'ready');
    const text = await waitForBanner(page, `figma-drop ${nextVersion} is ready to install.`);
    log.write(`  banner: ${JSON.stringify(text)}`);
  });

  const dialogTitle = () =>
    page.evaluate(`document.querySelector('dialog[open] h2')?.textContent ?? null`);

  await step('Cancel in the confirmation installs nothing', async () => {
    await clickButton(page, 'Restart to Install…');
    await waitUntil(dialogTitle, 'the confirmation dialog');
    await clickButton(page, 'Cancel', "document.querySelector('dialog[open]')");
    await waitUntil(async () => (await dialogTitle()) === null, 'the dialog closed');
    assert((await app.hook('updateStatus()')).state === 'ready', 'still ready');
    assert(await receiverListening(app, port), 'receiver still listening');
  });

  await step('Restart asks first, naming the version and the receiver pause', async () => {
    await clickButton(page, 'Restart to Install…');
    const title = await waitUntil(dialogTitle, 'the confirmation dialog');
    assert(title === `Restart to install figma-drop ${nextVersion}?`, `title ${title}`);
    const body = await page.evaluate(`document.querySelector('dialog[open] p').innerText`);
    assert(body.includes('The receiver stops while it restarts'), `body ${body}`);
    log.write(`  dialog: ${JSON.stringify(title)} / ${JSON.stringify(body)}`);
  });
  await screenshot(page, 'ready-confirm.png');

  await step('the page logged no errors', async () => {
    assert(errors.length === 0, `errors: ${errors.join(' | ')}`);
  });

  await step('confirming stops the receiver and the app exits through its quit path', async () => {
    assert((await app.listeningPorts()).includes(port), 'the app holds the test port before');
    // The app may exit before CDP answers the click's last event.
    await clickButton(page, 'Restart', "document.querySelector('dialog[open]')").catch((error) => {
      if (!/CDP socket/.test(error.message)) throw error;
    });
    await exitsAndFreesPort(app, port, 'restart');
    assert(
      appOutput.every((line) => !/Could not install the update|The update failed/.test(line)),
      'no update error in the app output',
    );
  });
  logRequests('run 1');
}

function logRequests(run) {
  log.write(`mock requests in ${run} (ms after launch):`);
  for (const { at, method, pathname } of mock.requests) log.write(`  ${at} ${method} ${pathname}`);
}

async function failedCheck(base) {
  log.write('');
  log.write('run 2: the feed answers HTTP 500');
  mock.mode = 'error';
  mock.requests.length = 0;
  mock.feedDelayMs = 1_000;
  const { app, page, port, errors } = await launch(base);

  await step('a failed startup check stays out of the window', async () => {
    const failed = await waitForUpdateState(app, 'failed', STARTUP_CHECK_MS + 15_000);
    assert(failed.origin === 'startup' && failed.reason === 'network', JSON.stringify(failed));
    assert((await bannerText(page)) === null, 'no banner');
    assert((await updateItem(app)).label === 'Check for Updates…', 'tray offers a check');
    await logTray(app, 'failed after the startup check');
  });

  await step('a check from the tray shows its progress, then the failure', async () => {
    await app.hook(`clickTray('updates')`);
    await waitForUpdateState(app, 'checking');
    assert((await updateItem(app)).label === 'Checking for Updates…', 'tray checking label');
    await logTray(app, 'checking');
    log.write(`  banner: ${JSON.stringify(await waitForBanner(page, 'Checking for updates…'))}`);
    const failed = await waitForUpdateState(app, 'failed');
    assert(failed.origin === 'user' && failed.reason === 'network', JSON.stringify(failed));
    const text = await waitForBanner(page, "figma-drop couldn't reach the update server.");
    assert(text.includes('Try again') && text.includes('Dismiss'), 'Try again and Dismiss');
    await logTray(app, 'failed after a user check');
    log.write(`  banner: ${JSON.stringify(text)}`);
  });
  await screenshot(page, 'failed.png');

  await step('the receiver keeps listening through failed checks', async () => {
    assert(await receiverListening(app, port), 'receiver still listening');
  });

  await step('the page logged no errors', async () => {
    assert(errors.length === 0, `errors: ${errors.join(' | ')}`);
  });

  await step('quit from the tray exits cleanly', async () => {
    await app.hook(`clickTray('quit')`).catch(() => {});
    await exitsAndFreesPort(app, port, 'quit');
  });
  logRequests('run 2');
}

async function main() {
  log.write('scratch library and user data under the system temp dir, free test port');
  log.write(`mock feed and zip on 127.0.0.1; app ${currentVersion}, feed offers ${nextVersion}`);
  log.write(`zip: ${zip.byteLength} bytes, sha256 ${zipSha256}`);
  await promisify(execFile)('pnpm', ['--filter', '@figma-drop/desktop', 'build'], {
    cwd: repoDir,
    maxBuffer: 16 * 1024 * 1024,
  });
  log.write('built @figma-drop/desktop');

  const { server, base } = await startMock();
  try {
    await availableThenInstall(base);
    await failedCheck(base);
  } finally {
    server.close();
  }
}

let failed = false;
try {
  await main();
  log.write('');
  log.write('ALL PASS');
} catch (error) {
  failed = true;
  log.write(`FAIL ${error.stack}`);
  log.write('app output:');
  for (const line of appOutput.slice(-40)) log.write(`  ${line}`);
} finally {
  const forced = await stopTracked();
  if (forced) {
    failed = true;
    log.write('FAIL a process needed SIGKILL');
  }
  await writeFile(join(proofDir, 'verify-updates.txt'), `${log.lines.join('\n')}\n`);
}
process.exitCode = failed ? 1 : 0;
