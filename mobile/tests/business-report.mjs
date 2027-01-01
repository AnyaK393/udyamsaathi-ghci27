import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import { formatErrorTag, signIn } from '../src/services/api.ts';

const sampleReport = {
  report_id: 'rep-1',
  profile_revision: 2,
  current_revision: 2,
  stale: false,
  created_at: 1700000000,
  explanation_mode: 'deterministic',
  explanations: {
    en: 'English report ready. Partial unit contribution is ₹45.00.',
    hi: 'हिन्दी रिपोर्ट तैयार। प्रति यूनिट योगदान ₹45.00।',
    mr: 'मराठी अहवाल तयार. प्रति युनिट योगदान ₹45.00.',
  },
  preview: {
    founder_name: 'Sunita',
    city: 'Pune',
    business_type: 'Pickle business',
    executive_overview: 'Grounded overview.',
    unit_contribution_paise: 4500,
    funding_need_paise: 1250000,
    own_contribution_paise: 500000,
    funding_gap_paise: 750000,
    potential_schemes: ['PM MUDRA'],
    missing_count: 3,
    missing_items: ['Existing customers'],
  },
  download_path: '/api/v1/documents/report/rep-1/download',
};

test('business report API fetches status, generates report, and validates PDF bytes', async t => {
  let returnBadPdf = false;
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    calls.push({ url, ...init });
    const path = new URL(url).pathname;
    if (path === '/health') return Response.json({ status: 'ready', synthetic_only: true });
    if (path.endsWith('/login')) return Response.json({ access_token: 'tok-r', token_type: 'bearer', role: 'founder', mode: 'live' });
    if (path.endsWith('/founder')) return Response.json({ mode: 'live', founder_id: 'f-1', profile_revision: 2, confirmed_fields: {} });
    if (path === '/api/v1/documents/report' && (!init?.method || init.method === 'GET')) {
      return Response.json({ mode: 'live', report: null });
    }
    if (path === '/api/v1/documents/report' && init.method === 'POST') {
      return Response.json({ mode: 'live', report: sampleReport });
    }
    if (path.endsWith('/download')) {
      if (returnBadPdf) return new Response('not-a-pdf', { headers: { 'content-type': 'text/plain' } });
      return new Response(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31]), {
        headers: { 'content-type': 'application/pdf' },
      });
    }
    return new Response(null, { status: 204 });
  });

  const client = await signIn('https://demo.invalid', 'password', 'sunita');
  assert.equal(await client.businessReport(), null);
  const generated = await client.generateBusinessReport();
  assert.equal(generated.report_id, 'rep-1');
  const bytes = await client.downloadBusinessReport('rep-1');
  assert.equal(String.fromCharCode(...bytes.slice(0, 5)), '%PDF-');
  returnBadPdf = true;
  await assert.rejects(client.downloadBusinessReport('rep-1'));
  await client.logout();
});

const source = readFileSync(new URL('../src/BusinessReportCard.tsx', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
}).outputText;

function mountCard(props, showPack) {
  const slots = [];
  let cursor = 0, language = 'en', tree;
  const pending = [];
  const equal = (a, b) => a && b && a.length === b.length && a.every((v, i) => v === b[i]);
  const react = {
    useState(initial) {
      const i = cursor++;
      if (!(i in slots)) slots[i] = typeof initial === 'function' ? initial() : initial;
      return [slots[i], value => { slots[i] = typeof value === 'function' ? value(slots[i]) : value; }];
    },
    useContext: () => ({ code: language }),
    useEffect(fn, deps) {
      const i = cursor++;
      const prev = slots[i];
      if (!prev || !equal(prev.deps, deps)) {
        pending.push(() => { prev?.cleanup?.(); slots[i] = { deps, cleanup: fn() }; });
      }
    },
  };
  const jsx = (type, p) => ({ type, props: p });
  const exports = {};
  const modules = {
    react,
    'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'Fragment' },
    'react-native': { Platform: { OS: 'android' }, Text: 'Text', View: 'View' },
    './ui': {
      Button: 'Button', Card: 'Card', Feedback: 'Feedback', colors: {}, Language: {},
      useLabel: () => (mr, en, hi) => ({ mr, en, hi })[language],
    },
    './services/api': { formatErrorTag },
    './services/documentFiles': { showPack },
  };
  vm.runInNewContext(compiled, { exports, require: key => modules[key] });
  function render() {
    cursor = 0;
    tree = exports.BusinessReportCard(props);
    while (pending.length) pending.shift()();
  }
  function nodes(node) {
    if (!node || typeof node !== 'object') return [];
    if (Array.isArray(node)) return node.flatMap(n => nodes(n));
    return [node, ...nodes(node.props?.children ?? null)];
  }
  return {
    render,
    text: () => JSON.stringify(tree),
    language: value => { language = value; },
    button: title => nodes(tree).find(n => n.type === 'Button' && n.props.title === title)?.props,
  };
}
const settle = () => new Promise(resolve => setImmediate(resolve));

test('BusinessReportCard generates, previews, translates explanations, opens and shares PDF, and handles stale state', async () => {
  const packCalls = [];
  let changed = 0;
  let currentReport = null;
  const client = {
    businessReport: async () => currentReport,
    generateBusinessReport: async () => {
      currentReport = sampleReport;
      return sampleReport;
    },
    downloadBusinessReport: async () => new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]),
  };
  const ui = mountCard(
    { client, revision: 2, onReportChanged: () => { changed++; } },
    async (bytes, open, prefix) => packCalls.push({ len: bytes.length, open, prefix }),
  );
  ui.render(); await settle(); ui.render();
  assert.ok(ui.button('Generate Business Report'));

  await ui.button('Generate Business Report').onPress(); ui.render();
  assert.equal(changed, 1);
  assert.match(ui.text(), /English report ready/);
  assert.match(ui.text(), /Pickle business/);
  assert.match(ui.text(), /PM MUDRA/);

  // Language switch updates explanation.
  ui.language('hi'); ui.render(); assert.match(ui.text(), /हिन्दी रिपोर्ट तैयार/);
  ui.language('mr'); ui.render(); assert.match(ui.text(), /मराठी अहवाल तयार/);
  ui.language('en'); ui.render();

  // Open PDF & Share PDF.
  await ui.button('Open PDF').onPress();
  await ui.button('Download / Share PDF').onPress();
  assert.deepEqual(packCalls, [
    { len: 5, open: true, prefix: 'udyamsaathi-business-report' },
    { len: 5, open: false, prefix: 'udyamsaathi-business-report' },
  ]);

  // Stale report disables Open/Share and prompts Regenerate.
  currentReport = { ...sampleReport, stale: true, profile_revision: 1, current_revision: 2 };
  const staleUi = mountCard({ client, revision: 2, onReportChanged: () => {} }, async () => {});
  staleUi.render(); await settle(); staleUi.render();
  assert.match(staleUi.text(), /Outdated/);
  assert.equal(staleUi.button('Open PDF').disabled, true);
  assert.equal(staleUi.button('Download / Share PDF').disabled, true);
});
