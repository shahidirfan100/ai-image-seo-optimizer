import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { chromium } from 'playwright';

const base = 'http://127.0.0.1:8080';
const out = 'browser-evidence';
const root = process.env.WP_ROOT;
const wp = (...args) => execFileSync('wp', ['--path=' + root, ...args], { encoding: 'utf8' }).trim();
const evalWp = (code) => wp('eval', code);
function runQueue() {
  const pending = () => JSON.parse(wp('cron', 'event', 'list', '--fields=hook', '--format=json')).filter(event => event.hook === 'aiiso_process_attachment').length;
  let count = pending();
  assert.ok(count > 0 && count <= 3, 'Expected bounded fixture queue');
  while (count > 0) {
    wp('cron', 'event', 'run', 'aiiso_process_attachment');
    const remaining = pending();
    assert.ok(remaining < count, 'Scheduled callback did not consume queue event');
    count = remaining;
  }
}
const fixture = JSON.parse(wp('option', 'get', 'aiiso_ci_fixture', '--format=json'));
const require = createRequire(import.meta.url);
const browser = await chromium.launch();
const faults = [];
const cancellations = [];
const timings = [];
const access = [];
const contexts = new Map();
await mkdir(out, { recursive: true });

async function contextFor(width, height, label, login = null) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, hasTouch: width < 800 });
  await context.tracing.start({ screenshots: true, snapshots: true, sources: false });
  contexts.set(context, label);
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  const cdp = await context.newCDPSession(page);
  await cdp.send('Network.enable');
  const requests = new Map();
  cdp.on('Network.requestWillBeSent', ({ requestId, request }) => requests.set(requestId, request.url));
  cdp.on('Network.responseReceived', ({ response, type }) => {
    if (response.status >= 400) faults.push({ label, type, url: response.url, status: response.status });
  });
  cdp.on('Network.loadingFailed', ({ requestId, errorText, canceled, type }) => {
    const issue = { label, type, url: requests.get(requestId), error: errorText };
    if (canceled && type === 'Document' && errorText === 'net::ERR_ABORTED') cancellations.push(issue);
    else faults.push(issue);
  });
  page.on('console', message => { if (message.type() === 'error') faults.push({ label, console: message.text(), location: message.location() }); });
  page.on('pageerror', error => faults.push({ label, exception: error.message }));
  if (login) {
    await page.goto(base + '/wp-login.php');
    await page.locator('#user_login').fill(login);
    await page.locator('#user_pass').fill('ci-disposable-only');
    await Promise.all([page.waitForURL(/wp-admin/), page.locator('#wp-submit').click()]);
    await page.waitForLoadState('networkidle');
  }
  return { page, context };
}
async function finish(context) {
  await context.tracing.stop({ path: out + '/' + contexts.get(context) + '.zip' });
  contexts.delete(context);
  await context.close();
}
async function go(page, slug) {
  const response = await page.goto(base + '/wp-admin/admin.php?page=' + slug, { waitUntil: 'load' });
  assert.equal(response.status(), 200, slug);
  await page.locator('.aiiso-wrap').waitFor({ state: 'visible' });
  await page.waitForLoadState('networkidle');
}
async function measure(page, label) {
  const layout = await page.evaluate(() => {
    const root = document.querySelector('.aiiso-wrap');
    const nav = performance.getEntriesByType('navigation')[0];
    const resources = performance.getEntriesByType('resource');
    return { width: innerWidth, actual: document.documentElement.scrollWidth, containerWidth: root.clientWidth,
      scrollWidth: root.scrollWidth, loadMs: nav?.loadEventEnd, resourceCount: resources.length,
      localAssets: resources.filter(r => r.name.includes('/plugins/ai-image-seo-optimizer/') && /\.(css|js)(\?|$)/.test(r.name)).length };
  });
  timings.push({ label, ...layout });
  assert.ok(layout.actual <= layout.width + 2 && layout.scrollWidth <= layout.containerWidth + 2, label + ': horizontal overflow: ' + JSON.stringify(layout));
  assert.ok(layout.loadMs < 15000, label + ': isolated page load exceeded 15 seconds');
  assert.ok(layout.localAssets <= 2, label + ': unexpected plugin script/style assets');
  await page.locator('.aiiso-wrap').screenshot({ path: out + '/' + label + '.png', animations: 'disabled' });
}
async function accessibility(page, label) {
  if (!await page.evaluate(() => !!window.axe)) await page.addScriptTag({ path: require.resolve('axe-core/axe.min.js') });
  const results = await page.evaluate(async () => {
    const r = await axe.run('.aiiso-wrap', { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] } });
    return r.violations.map(v => ({ id: v.id, impact: v.impact, nodes: v.nodes.map(n => n.target) }));
  });
  access.push({ label, results });
  const serious = results.filter(v => v.impact === 'critical' || v.impact === 'serious');
  if (serious.length) faults.push({ label, accessibility: serious });
}
const tabs = ['general', 'providers', 'metadata', 'context', 'advanced'];
try {
  for (const [width, height] of [[1440, 960], [782, 1000], [375, 812]]) {
    const { page, context } = await contextFor(width, height, 'admin-' + width, 'ci');
    for (const slug of ['aiiso', 'aiiso-library', 'aiiso-logs', 'aiiso-settings']) {
      await go(page, slug);
      await measure(page, width + '-' + slug);
      if (slug === 'aiiso-settings') {
        for (const tab of tabs) {
          const button = page.locator('[data-aiiso-tab="' + tab + '"]');
          await button.focus();
          assert.equal(await button.evaluate(el => document.activeElement === el), true, 'Keyboard focus in settings');
          await page.keyboard.press('Enter');
          await page.locator('[data-aiiso-tab-panel="' + tab + '"].is-active').waitFor({ state: 'visible' });
          await measure(page, width + '-settings-' + tab);
          if (width === 1440) await accessibility(page, 'settings-' + tab);
        }
      } else if (width === 1440) await accessibility(page, slug);
    }
    await finish(context);
  }

  const { page, context } = await contextFor(1440, 960, 'admin-functional', 'ci');
  await go(page, 'aiiso-settings');
  await page.locator('[data-aiiso-tab="providers"]').click();
  await page.locator('#aiiso-openrouter_keys').fill('ci-fixture-only-key');
  await page.locator('#aiiso-openrouter_models').fill('ci-fixture/model');
  await Promise.all([page.waitForURL(/aiiso-settings#providers/), page.locator('button[name="aiiso_test_after_save"][value="openrouter"]').click()]);
  await page.getByText('Last test passed', { exact: true }).waitFor();
  assert.equal(await page.locator('#aiiso-openrouter_keys').inputValue(), '', 'Saved key must not be rendered');
  assert.equal(evalWp('echo AIISO_Settings::keys("openrouter")[0] === "ci-fixture-only-key" ? "yes":"no";'), 'yes');
  assert.ok(Number(wp('option', 'get', 'aiiso_ci_provider_calls')) >= 1);
  await page.getByRole('button', { name: 'Save settings' }).click();
  await page.getByText('Settings saved successfully.', { exact: true }).waitFor();
  assert.equal(evalWp('echo AIISO_Settings::keys("openrouter")[0] === "ci-fixture-only-key" ? "yes":"no";'), 'yes', 'Blank key field should preserve saved key');

  // Bulk action only queues missing ALT images; execute the real scheduled callbacks in the fixture.
  await go(page, 'aiiso');
  await page.locator('#aiiso-bulk-mode').selectOption('missing');
  await page.getByRole('button', { name: 'Start optimization' }).click();
  await page.getByText(/Queued [0-9]+ image\(s\)/).waitFor();
  runQueue();
  assert.equal(wp('post', 'meta', 'get', String(fixture.author), '_wp_attachment_image_alt'), 'A synthetic blue square');
  assert.equal(wp('post', 'meta', 'get', String(fixture.owner), '_wp_attachment_image_alt'), 'Editorial ALT');
  assert.equal(wp('post', 'meta', 'get', String(fixture.decorative), '_aiiso_status'), 'decorative');

  // Regenerate replaces metadata only when explicitly forced; the restore control must restore originals.
  await go(page, 'aiiso-library');
  const ownerCard = page.locator('.aiiso-media-card').filter({ hasText: 'CI Owner Image' });
  await ownerCard.getByRole('link', { name: 'Generate / Regenerate' }).click();
  await page.getByText('Image queued for AI regeneration.', { exact: true }).waitFor();
  runQueue();
  assert.equal(wp('post', 'meta', 'get', String(fixture.owner), '_wp_attachment_image_alt'), 'A synthetic blue square');
  await page.reload({ waitUntil: 'networkidle' });
  await page.locator('.aiiso-media-card').filter({ hasText: 'CI generated title' }).getByRole('link', { name: 'Restore', exact: true }).click();
  await page.getByText('Previous metadata restored.', { exact: true }).waitFor();
  assert.equal(wp('post', 'meta', 'get', String(fixture.owner), '_wp_attachment_image_alt'), 'Editorial ALT');
  assert.equal(evalWp('echo wp_get_attachment_url(' + fixture.owner + ');'), fixture.url);
  // Missing nonce is an expected refusal; inspect HTTP separately from page network events.
  const deniedNonce = await context.request.post(base + '/wp-admin/admin-post.php', { form: { action: 'aiiso_save_settings' }, maxRedirects: 0 });
  assert.equal(deniedNonce.status(), 403);
  await finish(context);

  const author = await contextFor(1024, 800, 'author', 'ci-author');
  const denied = await author.context.request.get(base + '/wp-admin/admin.php?page=aiiso-settings');
  assert.equal(denied.status(), 403);
  await go(author.page, 'aiiso-library');
  assert.equal(await author.page.locator('.aiiso-media-card').filter({ hasText: 'CI Owner Image' }).getByRole('link', { name: 'Generate / Regenerate' }).count(), 0);
  assert.equal(await author.page.locator('.aiiso-media-card').filter({ hasText: 'CI Owner Image' }).getByRole('link', { name: 'Restore', exact: true }).count(), 0);
  await go(author.page, 'aiiso');
  await author.page.locator('#aiiso-bulk-mode').selectOption('all');
  await author.page.getByRole('button', { name: 'Start optimization' }).click();
  await author.page.getByText('Queued 1 image(s).', { exact: true }).waitFor();
  assert.equal(wp('post', 'meta', 'get', String(fixture.owner), '_aiiso_status'), 'restored', 'Author must not queue another user’s attachment');
  await finish(author.context);

  const guest = await contextFor(375, 812, 'front-end');
  const front = await guest.page.goto(base + '/?p=' + fixture.post, { waitUntil: 'load' });
  assert.equal(front.status(), 200);
  assert.equal(await guest.page.locator('img.wp-image-' + fixture.owner).getAttribute('alt'), 'Editorial ALT');
  assert.equal(await guest.page.locator('script[src*="/plugins/ai-image-seo-optimizer/"],link[href*="/plugins/ai-image-seo-optimizer/"]').count(), 0, 'Admin assets must not load on frontend');
  await finish(guest.context);

  assert.equal(evalWp('update_option("aiiso_ci_mode","error"); $r=AIISO_Provider::test("openrouter"); echo is_wp_error($r) ? "denied":"unexpected";'), 'denied');
  assert.deepEqual(faults, [], 'Browser/network/accessibility errors');
} catch (error) {
  faults.push({ testFailure: String(error.stack || error) });
  process.exitCode = 1;
} finally {
  for (const [context, label] of contexts) {
    await context.tracing.stop({ path: out + '/' + label + '-failure.zip' }).catch(() => {});
  }
  await writeFile(out + '/report.json', JSON.stringify({ faults, cancellations, timings, access }, null, 2));
  await browser.close();
  console.log(JSON.stringify({ faults, testedPages: timings.length, timings }, null, 2));
}
