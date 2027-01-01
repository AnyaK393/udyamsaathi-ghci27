import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import { signIn } from '../src/services/api.ts';
import { documentStatuses, readReadiness } from '../src/services/documentChecklist.ts';

const data = { mode: 'live', scheme_id: null, prepared: 0, total: 1, items: [{
  id: 'pan', title: { en: 'PAN', hi: 'पैन', mr: 'पॅन' }, note: { en: 'Check', hi: 'जाँचें', mr: 'तपासा' },
  status: 'missing', source: 'none', requirement: 'unknown',
}] };

test('checklist API authenticates, sends only IDs and status, propagates errors, separates sessions', async t => {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    calls.push({url, ...init});
    const path = new URL(url).pathname;
    if (path === '/health') return Response.json({status: 'ready', synthetic_only: true});
    if (path.endsWith('/login')) return Response.json({ access_token: JSON.parse(init.body).username,
      token_type: 'bearer', role: 'founder', mode: 'live' });
    if (path.endsWith('/founder')) return Response.json({mode: 'live', founder_id: init.headers.Authorization,
      profile_revision: 0, confirmed_fields: {}});
    if (path.endsWith('/session')) return new Response(null, {status: 204});
    if (JSON.parse(init.body ?? '{}').status === 'needs_review') return new Response(null, {status: 503});
    return Response.json(data);
  });
  const first = await signIn('https://demo.invalid', 'password', 'first');
  await first.documentReadiness(null);
  assert.equal(calls.at(-1).url, 'https://demo.invalid/api/v1/documents/readiness');
  await first.documentReadiness('PMMY');
  assert.match(calls.at(-1).url, /scheme_id=PMMY$/);
  await first.updateDocumentReadiness('PMMY', 'business_proof', 'prepared');
  assert.deepEqual(JSON.parse(calls.at(-1).body), {scheme_id: 'PMMY', document_id: 'business_proof', status: 'prepared'});
  assert.equal(calls.at(-1).headers.Authorization, 'Bearer first');
  await assert.rejects(first.updateDocumentReadiness(null, 'pan', 'needs_review'));
  await first.logout();
  const second = await signIn('https://demo.invalid', 'password', 'second');
  assert.equal((await second.documentReadiness(null)).prepared, 0);
  assert.equal(calls.at(-1).headers.Authorization, 'Bearer second');
});

// Exercise actual screen hooks and handlers without a native device or new dependency.
const source = readFileSync(new URL('../src/app/(tabs)/documents.tsx', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source + '\nexport { Checklist, Workspace };', {
  compilerOptions: {module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX},
}).outputText;
function screen(name, props) {
  const slots = []; let cursor = 0, effect, deps, cleanup, tree, language = 'en';
  const equal = (a, b) => a && a.length === b.length && a.every((v, i) => v === b[i]);
  const react = {
    useState(initial) { const i = cursor++; if (!(i in slots)) slots[i] = initial;
      return [slots[i], value => { slots[i] = typeof value === 'function' ? value(slots[i]) : value; }]; },
    useRef(value) { const i = cursor++; return slots[i] ??= {current: value}; },
    useContext: () => ({code: language}),
    useCallback: (fn, args) => Object.assign(fn, {deps: args}),
  };
  const jsx = (type, props) => ({type, props});
  const exports = {};
  const navCalls = [];
  const modules = {
    react, 'react/jsx-runtime': {jsx, jsxs: jsx},
    'react-native': {ActivityIndicator: 'Spinner', Text: 'Text', View: 'View'},
    'expo-router': {router: {navigate(target) { navCalls.push(target); }}, useLocalSearchParams: () => ({}), useFocusEffect(fn) {
      if (!equal(deps, fn.deps)) { cleanup?.(); deps = fn.deps; effect = fn; }
    }},
    '../../Founder': {useFounder: () => ({})},
    '../../BusinessReportCard': {BusinessReportCard: 'BusinessReportCard'},
    '../../DocumentScanner': {DocumentScanner: 'DocumentScanner'},
    '../../GuidanceSection': {GuidanceSection: 'GuidanceSection'},
    '../../ui': {Button: 'Button', Card: 'Card', Page: 'Page', colors: {}, Language: {},
      useLabel: () => (mr, en, hi) => ({mr, en, hi})[language]},
    '../../services/api': {formatErrorTag: err => err instanceof Error ? err.message : ''},
    '../../services/schemeCatalog': {readCatalog: d => d.schemes},
    '../../services/documentChecklist': {documentStatuses, readReadiness},
  };
  vm.runInNewContext(compiled, {exports, require: key => modules[key]});
  function render() { cursor = 0; tree = exports[name](props); if (effect) { const fn = effect; effect = null; cleanup = fn(); } }
  function nodes(node) { if (!node || typeof node !== 'object') return []; if (Array.isArray(node)) return node.flatMap(n => nodes(n));
    return [node, ...nodes(node.props?.children ?? null)]; }
  return {render, navCalls, nodes: () => nodes(tree), text: () => JSON.stringify(tree), language: value => { language = value; },
    unmount: () => cleanup?.(), button: title => nodes(tree).find(n => n.type === 'Button' && n.props.title === title)?.props};
}
const settle = () => new Promise(resolve => setImmediate(resolve));

test('screen loading, all languages, saved progress, save failure and retry', async () => {
  let resolve, rejectSave = false;
  const client = {documentReadiness: () => new Promise(r => { resolve = r; }),
    updateDocumentReadiness: async (_scheme, _id, status) => {
      if (rejectSave) throw Error('offline');
      return {...data, prepared: 1, items: [{...data.items[0], status, source: 'self_reported'}]};
    }};
  const ui = screen('Checklist', {client, scheme: null, revision: 0, title: 'General'});
  ui.render(); ui.render(); assert.match(ui.text(), /Loading checklist/);
  resolve(data); await settle(); ui.render();
  for (const [lang, prepared, pan] of [['en','Prepared','PAN'], ['hi','तैयार','पैन'], ['mr','तयार','पॅन']]) {
    ui.language(lang); ui.render(); assert.ok(ui.button(prepared)); assert.ok(ui.text().includes(pan));
  }
  ui.language('en'); ui.render(); await ui.button('Prepared').onPress(); ui.render();
  assert.equal(ui.nodes().find(n => n.props?.accessibilityRole === 'progressbar').props.accessibilityValue.now, 1);
  rejectSave = true; await ui.button('Missing').onPress(); ui.render();
  assert.match(ui.text(), /Could not confirm loading or saving/);
  assert.equal(ui.button('Missing').disabled, true);
  ui.button('Reload checklist').onPress(); ui.render(); ui.render();
  resolve(data); await settle(); ui.render(); assert.equal(ui.button('Prepared').disabled, false);
  ui.unmount();
});

test('screen empty, load error, and late responses after scheme departure', async () => {
  let resolve;
  const props = {scheme: 'PMMY', revision: 0, title: 'PMMY', client: {documentReadiness: () => new Promise(r => {resolve = r;})}};
  const old = screen('Checklist', props); old.render(); old.render(); old.unmount();
  resolve({...data, prepared: 1}); await settle(); old.render(); assert.match(old.text(), /Loading checklist/);
  const empty = screen('Checklist', {...props, client: {documentReadiness: async () => ({...data, scheme_id: 'PMMY', total: 0, items: []})}});
  empty.render(); await settle(); empty.render(); assert.match(empty.text(), /No document requirements listed/);
  assert.equal(empty.nodes().some(n => n.props?.accessibilityRole === 'progressbar'), false);
  const failed = screen('Checklist', {...props, client: {documentReadiness: async () => {throw Error('offline');}}});
  failed.render(); await settle(); failed.render(); assert.ok(failed.button('Reload checklist'));
});

 test('reject wrong scheme, fabricated progress, malformed statuses and missing translations', () => {
  assert.equal(readReadiness(data, null), data);
  for (const patch of [{scheme_id: 'PMMY'}, {mode: 'fixture'}, {prepared: 1}, {total: 0},
    {items: [{...data.items[0], status: 'verified'}]}, {items: [{...data.items[0], title: {en: 'PAN'}}]}])
    assert.throws(() => readReadiness({...data, ...patch}, null));
 });

test('dashboard switches between existing catalog scheme IDs and general checklist', async () => {
  const schemes = [{id: 'PMMY', name: {en: 'PM MUDRA', hi: 'पीएम मुद्रा', mr: 'पीएम मुद्रा'}},
    {id: 'PMEGP_NEW', name: {en: 'PMEGP', hi: 'पीएमईजीपी', mr: 'पीएमईजीपी'}}];
  const ui = screen('Workspace', {client: {browseSchemes: async () => ({version: 1, schemes})}, revision: 0});
  ui.render(); await settle(); ui.render();
  const selection = () => ui.nodes().find(node => typeof node.type === 'function' && node.type.name === 'Checklist').props.scheme;
  assert.equal(selection(), null);
  ui.button('Select a scheme').onPress(); ui.render(); ui.button('PM MUDRA').onPress(); ui.render(); assert.equal(selection(), 'PMMY');
  ui.button('Select a scheme').onPress(); ui.render(); ui.button('PMEGP').onPress(); ui.render(); assert.equal(selection(), 'PMEGP_NEW');
  ui.button('Select a scheme').onPress(); ui.render(); ui.button('General preparation').onPress(); ui.render(); assert.equal(selection(), null);
  ui.button('Select a scheme').onPress(); ui.language('hi'); ui.render(); assert.ok(ui.button('पीएम मुद्रा'));
  ui.language('mr'); ui.render(); assert.ok(ui.button('सामान्य तयारी'));
});

test('Capital handoff opens selected scheme checklist and returns to the same Capital scheme', async () => {
  const schemes = [{id: 'PMMY', name: {en: 'PM MUDRA', hi: 'पीएम मुद्रा', mr: 'पीएम मुद्रा'}}];
  const ui = screen('Workspace', {
    client: {browseSchemes: async () => ({version: 1, schemes})},
    revision: 0,
    initialScheme: 'PMMY',
    fromCapital: true,
  });
  ui.render(); await settle(); ui.render();
  const selection = () => ui.nodes().find(node => typeof node.type === 'function' && node.type.name === 'Checklist').props.scheme;
  assert.equal(selection(), 'PMMY');
  ui.button('Back to Capital scheme').onPress();
  assert.equal(JSON.stringify(ui.navCalls), JSON.stringify([{pathname: '/capital', params: {scheme_id: 'PMMY'}}]));
});
