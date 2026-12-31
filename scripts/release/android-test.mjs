// Emulator test of the Android app (release.yml, job `android-test`). Needs Node 22 and adb.
// 1. The signed release APK must get past the splash (checked through the accessibility tree).
// 2. The debug APK of the same code is driven through WebView DevTools: typing, sidebar,
//    settings, back button and persistence across a restart.
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';

const PKG = 'app.daftar.workspace';
const OUT = 'android-test';
const { RELEASE_APK, DEBUG_APK } = process.env;
const TITLE = 'صفحه آزمایشی';
const TYPED = 'HelloFromKeyboard';
const PERSIAN = 'متن فارسی ماندگار';

mkdirSync(OUT, { recursive: true });
const report = [];
const problems = [];
const exceptions = [];
const log = (line) => {
  console.log(line);
  report.push(line);
};

const adb = (...args) => execFileSync('adb', args, { encoding: 'utf8', maxBuffer: 1 << 27 });
const save = (name, data) => writeFileSync(`${OUT}/${name}`, data);
const screenshot = (name) =>
  save(`${name}.png`, execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 1 << 27 }));
const logcat = (name) => {
  const text = adb('logcat', '-d', '-v', 'threadtime');
  save(`${name}-logcat.txt`, text);
  if (
    new RegExp(`FATAL EXCEPTION[\\s\\S]{0,400}${PKG}|Fatal signal[^\\n]*daftar|ANR in ${PKG}`, 'i').test(
      text,
    )
  ) {
    problems.push(`${name}: native crash or ANR in logcat`);
  }
};
const launch = () => adb('shell', 'am', 'start', '-W', '-n', `${PKG}/.MainActivity`);
const stop = async () => {
  adb('shell', 'input', 'keyevent', 'KEYCODE_HOME');
  await sleep(2000);
  adb('shell', 'am', 'force-stop', PKG);
  await sleep(1000);
};

async function until(what, probe, timeout = 60_000) {
  const end = Date.now() + timeout;
  let last;
  while (Date.now() < end) {
    try {
      const value = await probe();
      if (value) return value;
    } catch (error) {
      last = error;
    }
    await sleep(500);
  }
  throw new Error(`timed out: ${what}${last ? ` (${last.message})` : ''}`);
}

function uiDump() {
  adb('shell', 'uiautomator', 'dump', '/sdcard/ui.xml');
  return adb('exec-out', 'cat', '/sdcard/ui.xml');
}

async function releaseSmoke() {
  log('== signed release APK ==');
  adb('install', '-r', RELEASE_APK);
  adb('logcat', '-c');
  for (const run of ['first', 'relaunch']) {
    launch();
    let xml = '';
    try {
      await until(
        `release ${run} start shows the app`,
        () => {
          xml = uiDump();
          if (xml.includes('دفتر اجرا نشد')) throw new Error('startup guard is showing');
          return /رد کردن|باز کردن نوار کناری|نوار کناری|صفحه جدید|تنظیمات/.test(xml);
        },
        90_000,
      );
      log(`ok: release APK shows app content (${run} start)`);
    } finally {
      save(`release-${run}-ui.xml`, xml);
      await sleep(2000);
      screenshot(`release-${run}`);
      logcat(`release-${run}`);
    }
    await stop();
  }
  adb('uninstall', PKG);
}

/** Minimal DevTools protocol client for the app's WebView. */
async function connect() {
  const pid = await until('app process', () => adb('shell', 'pidof', PKG).trim());
  adb('forward', 'tcp:9222', `localabstract:webview_devtools_remote_${pid}`);
  const target = await until('DevTools page', async () => {
    const list = await (await fetch('http://127.0.0.1:9222/json')).json();
    return list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
  });
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = () => reject(new Error('DevTools socket failed'));
  });
  let id = 0;
  const pending = new Map();
  ws.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    if (message.id) {
      pending.get(message.id)?.(message);
      pending.delete(message.id);
      return;
    }
    const p = message.params;
    if (message.method === 'Runtime.exceptionThrown') {
      const d = p.exceptionDetails;
      exceptions.push(`${d.text} ${d.exception?.description ?? d.exception?.value ?? ''}`);
    } else if (message.method === 'Runtime.consoleAPICalled' && /error|warn/.test(p.type)) {
      log(`console.${p.type}: ${p.args.map((a) => a.value ?? a.description).join(' ')}`);
    } else if (message.method === 'Log.entryAdded' && /error|warning/.test(p.entry.level)) {
      const line = `webview ${p.entry.level}: ${p.entry.text} ${p.entry.url ?? ''}`.slice(0, 600);
      log(line);
      if (line.includes('Content Security Policy')) problems.push(line);
    }
  };
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const n = ++id;
      const timer = setTimeout(() => reject(new Error(`${method} timed out`)), 20_000);
      pending.set(n, (m) => {
        clearTimeout(timer);
        if (m.error) reject(new Error(m.error.message));
        else resolve(m.result);
      });
      ws.send(JSON.stringify({ id: n, method, params }));
    });
  await send('Runtime.enable');
  await send('Log.enable');
  const evaluate = async (expression) => {
    const r = await send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description);
    return r.result.value;
  };
  const q = (selector) => `document.querySelector(${JSON.stringify(selector)})`;
  const wait = (what, expression, timeout) => until(what, () => evaluate(expression), timeout);
  /** A real touch at the centre of the element. */
  const tap = async (selector) => {
    await wait(`${selector} exists`, `!!${q(selector)}`, 20_000);
    await evaluate(`${q(selector)}.scrollIntoView({ block: 'nearest', inline: 'nearest' })`);
    await sleep(700); // drawer and dialog transitions
    const point = await evaluate(`(() => {
      const r = ${q(selector)}.getBoundingClientRect();
      const x = r.left + r.width / 2, y = r.top + Math.min(r.height / 2, 24);
      const hit = document.elementFromPoint(x, y);
      return { x, y, ok: !!hit && (${q(selector)}.contains(hit) || hit.contains(${q(selector)})),
        hit: hit ? hit.outerHTML.slice(0, 120) : null };
    })()`);
    if (!point.ok) throw new Error(`${selector} is covered or off screen: ${point.hit}`);
    const touch = { x: point.x, y: point.y };
    await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [touch] });
    await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await sleep(500);
  };
  return { send, evaluate, wait, tap, close: () => ws.close() };
}

const STARTED = `document.readyState === 'complete'
  && !document.documentElement.classList.contains('desktop-booting')
  && getComputedStyle(document.getElementById('desktop-splash')).display === 'none'
  && !document.getElementById('boot-error')
  && !!document.querySelector('[data-app-shell] main h1')`;

const EXPAND = 'button[aria-label="باز کردن نوار کناری"]';
const SIDEBAR_OPEN = `document.querySelector('[data-app-shell]').dataset.sidebar === 'open'`;

async function start(name) {
  launch();
  const page = await connect();
  try {
    await page.wait('app content without splash', STARTED, 60_000);
  } catch (error) {
    const state = await page.evaluate(
      `document.documentElement.className + '\\n' + document.body.innerText.slice(0, 2000)`,
    );
    log(`page state:\n${state}`);
    screenshot(`${name}-failed`);
    throw error;
  }
  return page;
}

async function openSidebar(page) {
  if (!(await page.evaluate(SIDEBAR_OPEN))) await page.tap(EXPAND);
  await page.wait('sidebar open', SIDEBAR_OPEN, 10_000);
}

async function deepTest() {
  log('== debug APK (same code), driven through DevTools ==');
  adb('install', '-r', DEBUG_APK);
  adb('logcat', '-c');
  let page = await start('debug-first');
  log(`ok: started without splash. ${await page.evaluate('navigator.userAgent')}`);
  log(
    `viewport ${await page.evaluate('innerWidth + "x" + innerHeight')}, sidebar ${await page.evaluate(`document.querySelector('[data-app-shell]').dataset.sidebar`)}`,
  );
  await sleep(2500);
  screenshot('01-first-run');

  // The welcome tour is modal on the first run.
  const card = await page.evaluate(`(() => {
    const r = document.querySelector('[role="dialog"]')?.getBoundingClientRect();
    return r ? { left: r.left, right: r.right, width: innerWidth } : null;
  })()`);
  if (card && (card.left < 0 || card.right > card.width + 1)) {
    problems.push(`welcome tour is off screen: ${JSON.stringify(card)}`);
  }
  const skipped = await page.evaluate(`(() => {
    const b = [...document.querySelectorAll('[role="dialog"] button')].find((x) => x.textContent.includes('رد کردن'));
    b?.click();
    return !!b;
  })()`);
  log(skipped ? 'ok: welcome tour shown and skipped' : 'note: no welcome tour');
  await sleep(800);
  if (skipped && (await page.evaluate(SIDEBAR_OPEN))) {
    problems.push('the drawer stays open after the welcome tour');
  }
  screenshot('02-welcome');
  const width = await page.evaluate(
    `document.querySelector('main').getBoundingClientRect().width + ' / ' + document.documentElement.scrollWidth + ' / ' + innerWidth`,
  );
  log(`main width / scroll width / viewport: ${width}`);
  const [main, scroll, viewport] = width.split(' / ').map(Number);
  if (main < viewport * 0.8 || scroll > viewport + 1) problems.push(`broken phone layout: ${width}`);

  await openSidebar(page);
  screenshot('03-sidebar');
  log('ok: sidebar opens');

  await page.tap('[data-tour="new"] button[aria-label="صفحه جدید"]');
  await page.wait('new empty page', `document.querySelector('main h1 input')?.value === ''`, 15_000);
  log('ok: new page created');
  if (await page.evaluate(SIDEBAR_OPEN)) {
    problems.push('the drawer stays over the new page');
    screenshot('04-drawer-stays');
    await page.evaluate(
      `document.querySelector('button[aria-label="بستن نوار کناری"]').click()`,
    );
  }
  await page.tap('main h1 input');
  await page.send('Input.insertText', { text: TITLE });
  await page.tap('main .ProseMirror');
  await sleep(4000); // the on-screen keyboard may still be starting
  await page.evaluate(
    `window.__keys = 0; addEventListener('keydown', () => window.__keys++, true)`,
  );
  const editorText = `document.querySelector('main .ProseMirror').textContent`;
  const expected = [PERSIAN];
  for (let attempt = 1; attempt <= 3 && expected.length === 1; attempt++) {
    adb('shell', 'input', 'text', TYPED); // through the Android input system
    try {
      await page.wait('key input', `${editorText}.includes('${TYPED}')`, 6_000);
      expected.push(TYPED);
      log(`ok: Android key input reaches the editor (attempt ${attempt})`);
    } catch {
      log(
        await page.evaluate(
          `'key input missing: focus=' + document.activeElement?.className + ' keydowns=' + window.__keys`,
        ),
      );
    }
  }
  if (expected.length === 1) problems.push('Android key input never reached the editor');
  // Commit the keyboard's composing word first: a DevTools insert would overwrite part of it.
  adb('shell', 'input', 'keyevent', 'KEYCODE_ENTER');
  await sleep(1500);
  await page.send('Input.insertText', { text: PERSIAN });
  const kept = expected.map((t) => `${editorText}.includes('${t}')`).join(' && ');
  await page.wait('Persian text in the editor', kept, 10_000);
  log('ok: Persian text typed');
  screenshot('05-typed');
  adb('shell', 'input', 'keyevent', 'KEYCODE_ESCAPE');

  await openSidebar(page);
  await page.tap('[data-tour="settings"]');
  await page.wait('settings dialog', `!!document.querySelector('[role="dialog"]')`, 10_000);
  await sleep(800);
  screenshot('06-settings');
  log('ok: settings open');
  adb('shell', 'input', 'keyevent', 'KEYCODE_BACK');
  try {
    await page.wait('back closes settings', `!document.querySelector('[role="dialog"]')`, 8_000);
    log('ok: Android back closes settings');
  } catch (error) {
    problems.push(error.message);
    screenshot('07-back-failed');
  }

  await sleep(3000); // autosave
  page.close();
  await stop();
  page = await start('debug-relaunch');
  await openSidebar(page);
  await page.wait(
    'the new page is in the tree after restart',
    `[...document.querySelectorAll('[role="treeitem"]')].some((e) => e.textContent.includes('${TITLE}'))`,
    15_000,
  );
  // Open it through the tree.
  await page.evaluate(`(() => {
    const item = [...document.querySelectorAll('[role="treeitem"]')].filter((e) => e.textContent.includes('${TITLE}')).pop();
    const label = document.getElementById(item.getAttribute('aria-labelledby'));
    (label.closest('a,button') ?? label).click();
  })()`);
  await page.wait('text kept after restart', kept, 15_000);
  await page.evaluate(`document.querySelector('button[aria-label="بستن نوار کناری"]')?.click()`);
  await sleep(1500);
  screenshot('08-after-restart');
  log('ok: title and text survive closing and reopening the app');
  page.close();
}

try {
  adb('shell', 'settings', 'put', 'secure', 'stylus_handwriting_enabled', '0');
  // A slow emulator's own "isn't responding" dialogs (launcher, System UI) would cover the app.
  // ANRs of the app itself are still caught in logcat.
  adb('shell', 'settings', 'put', 'global', 'hide_error_dialogs', '1');
  adb('shell', 'am', 'broadcast', '-a', 'android.intent.action.CLOSE_SYSTEM_DIALOGS');
  await sleep(15_000); // let the freshly booted device settle
  await releaseSmoke();
  await deepTest();
} catch (error) {
  problems.push(error.message);
  try {
    screenshot('failure');
    save('failure-ui.xml', uiDump());
  } catch {
    // The device may be gone; the original error matters.
  }
} finally {
  try {
    logcat('final');
    const consoleLines = adb('logcat', '-d')
      .split('\n')
      .filter((l) => /Tauri\/Console|CONSOLE|RustStdoutStderr|chromium.*(ERROR|Uncaught)/.test(l));
    save('webview-console.txt', consoleLines.join('\n'));
  } catch {
    // Same as above.
  }
  for (const e of exceptions) problems.push(`uncaught: ${e.slice(0, 800)}`);
  log(problems.length ? `FAILED:\n${problems.join('\n')}` : 'PASSED');
  save('report.txt', report.join('\n'));
  // An open DevTools socket must not keep the job running.
  process.exit(problems.length ? 1 : 0);
}
