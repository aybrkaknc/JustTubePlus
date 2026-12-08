/*
 * Updates ad blocking from uBlock Origin (GPL-3.0):
 *   node scripts/update_adblock.mjs            fetch the latest, then build
 *   node scripts/update_adblock.mjs --offline  build from vendor/ublock
 *
 * Fetches uBlock's scriptlets (unchanged) into vendor/ublock/js, keeps the
 * YouTube rules from uAssets in vendor/ublock/youtube-rules.txt, and writes
 * extension/content/adblock.js from both. Run it when ads start getting
 * through, then reload the extension.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const VENDOR = join(ROOT, 'vendor', 'ublock');
const RULES = join(VENDOR, 'youtube-rules.txt');
const OUT = join(ROOT, 'extension', 'content', 'adblock.js');
const HOSTS = ['youtube.com', 'www.youtube.com', 'youtube.*', 'www.youtube.*'];
const LISTS = ['filters.txt', 'quick-fixes.txt', 'unbreak.txt'];
// What uBlock's "!#if" lines ask about, for Chrome with the full scriptlets.
const ENV = { env_chromium: true, ext_ublock: true, cap_user_stylesheet: true };

const offline = process.argv.includes('--offline');

async function get(url, json = false) {
  const response = await fetch(url, { headers: { 'User-Agent': 'justtubeplus-update' } });
  if (!response.ok) throw new Error(`${response.status} ${url}`);
  return json ? response.json() : response.text();
}

function save(path, text) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text.replace(/\r\n/g, '\n'));
}

// ---- Scriptlet sources ----

async function fetchScriptlets() {
  const { sha } = await get('https://api.github.com/repos/gorhill/uBlock/commits/master', true);
  const files = await get(`https://api.github.com/repos/gorhill/uBlock/contents/src/js/resources?ref=${sha}`, true);
  const paths = [...files.map((f) => `resources/${f.name}`), 'arglist-parser.js', 'jsonpath.js', 'urlskip.js'];
  for (const path of paths) save(join(VENDOR, 'js', path), await get(`https://raw.githubusercontent.com/gorhill/uBlock/${sha}/src/js/${path}`));
  save(join(VENDOR, 'package.json'), '{ "type": "module" }\n');
  return sha;
}

// ---- Rules ----

/** True or false for a "!#if" expression. Unknown names are false. */
function condition(expression) {
  const js = expression.replace(/[a-z_][a-z0-9_]*/gi, (name) => String(name === 'true' || !!ENV[name]));
  if (!/^(?:true|false|[\s()!&|])+$/.test(js)) return false;
  return Function(`return (${js});`)();
}

/** A list's lines, with "!#if" applied and "!#include" files read. */
async function lines(base, name) {
  const out = [];
  const stack = [];
  for (const line of (await get(base + name)).split(/\r?\n/)) {
    if (line.startsWith('!#if ')) stack.push(condition(line.slice(5).trim()));
    else if (line.startsWith('!#else')) stack.push(!stack.pop());
    else if (line.startsWith('!#endif')) stack.pop();
    else if (stack.includes(false)) continue;
    else if (line.startsWith('!#include ')) out.push(...(await lines(base, line.slice(10).trim())));
    else out.push(line);
  }
  return out;
}

function forYouTube(domains) {
  const list = domains.split(',');
  return list.some((d) => HOSTS.includes(d)) && !list.some((d) => d.startsWith('~') && HOSTS.includes(d.slice(1)));
}

async function fetchRules() {
  const { sha } = await get('https://api.github.com/repos/uBlockOrigin/uAssets/commits/master', true);
  const base = `https://raw.githubusercontent.com/uBlockOrigin/uAssets/${sha}/filters/`;
  const rules = new Set();
  const exceptions = new Set();
  for (const list of LISTS) {
    for (const line of await lines(base, list)) {
      const match = /^([^#\s]+)(#@?#)\+js\((.*)\)$/.exec(line);
      if (!match || !forYouTube(match[1])) continue;
      (match[2] === '##' ? rules : exceptions).add(match[3]);
    }
  }
  return { sha, rules: [...rules].filter((r) => !exceptions.has(r)) };
}

// ---- Build ----

async function build() {
  const text = readFileSync(RULES, 'utf8').split('\n');
  const header = text.filter((l) => l.startsWith('#'));
  const rules = text.filter((l) => l && !l.startsWith('#'));
  const load = (path) => import(pathToFileURL(join(VENDOR, 'js', path)).href);
  const { builtinScriptlets } = await load('resources/scriptlets.js').then((m) => (m.builtinScriptlets ? m : load('resources/base.js').then((b) => ({ builtinScriptlets: b.registeredScriptlets }))));
  const { ArglistParser } = await load('arglist-parser.js');

  const byName = new Map();
  for (const s of builtinScriptlets) for (const name of [s.name, ...(s.aliases ?? [])]) byName.set(name, s);

  const used = new Map(); // name → scriptlet, dependencies first
  function need(name) {
    const s = byName.get(name);
    if (!s) throw new Error(`unknown scriptlet ${name}`);
    if (used.has(s.name)) return s;
    for (const d of s.dependencies ?? []) need(typeof d === 'function' ? d.details.name : d);
    used.set(s.name, s);
    return s;
  }

  function args(source) {
    const parser = new ArglistParser();
    const out = [];
    for (let at = 0; at < source.length; ) {
      const found = parser.nextArg(source, at);
      let arg = source.slice(found.argBeg, found.argEnd);
      if (found.transform) arg = parser.normalizeArg(arg);
      out.push(arg);
      at = found.separatorEnd;
    }
    return out;
  }

  const calls = [];
  const skipped = [];
  for (const rule of rules) {
    const [name, ...rest] = args(rule);
    const full = name.endsWith('.js') || name.endsWith('.fn') ? name : `${name}.js`;
    if (!byName.has(full)) {
      skipped.push(name);
      continue;
    }
    const s = need(full);
    calls.push(`  try { ${s.fn.name}(${rest.map((a) => JSON.stringify(a)).join(', ')}); } catch {}`);
  }

  const code = `/*
 * Blocks YouTube's ads with uBlock Origin's scriptlets and YouTube rules.
 * GENERATED by scripts/update_adblock.mjs: don't edit.
 *
 * uBlock Origin, Copyright (C) 2014-present Raymond Hill and contributors.
 * License: GNU General Public License v3.0 or later (see LICENSE).
${header.map((l) => ` * ${l.slice(2)}`).join('\n')}
 *
 * Runs in the page before YouTube's own scripts. The setting is read from
 * content.js's saved copy, so a change applies from the next page load.
 */
(function () {
  if (location.hostname !== 'www.youtube.com') return;
  try {
    const s = JSON.parse(localStorage.getItem('justtube:cache'));
    if (s && (s.enabled === false || s.blockAds === false)) return;
  } catch {}
  const scriptletGlobals = {};

${[...used.values()].map((s) => s.fn.toString()).join('\n\n')}

${calls.join('\n')}
})();
`;
  save(OUT, code);
  console.log(`${calls.length} rules, ${used.size} functions${skipped.length ? `, skipped: ${skipped.join(' ')}` : ''}`);
}

if (!offline) {
  const code = await fetchScriptlets();
  const { sha, rules } = await fetchRules();
  save(RULES, `# uBlock scriptlets: gorhill/uBlock@${code}\n# YouTube rules: uBlockOrigin/uAssets@${sha}\n# Fetched ${new Date().toISOString().slice(0, 10)}\n${rules.join('\n')}\n`);
}
await build();
