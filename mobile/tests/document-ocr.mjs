import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import { ApiRequestError, formatErrorTag, signIn } from '../src/services/api.ts';
import {
  buildIdentityPayload,
  draftFromScan,
  extractLast4,
  scanErrorKey,
} from '../src/services/documentReview.ts';

test('draftFromScan and buildIdentityPayload mask IDs, allow corrections, and never invent missing fields', () => {
  assert.equal(extractLast4('XXXX XXXX 9012'), '9012');
  assert.equal(extractLast4('XXXXX1234X'), '1234');
  assert.equal(extractLast4('invalid'), '');

  const partial = draftFromScan({
    scan_id: 's1',
    document_type: 'aadhaar',
    confirmation_state: 'proposed',
    fields: { masked_reference: 'XXXX XXXX 9012' },
  });
  assert.deepEqual(partial, { last4: '9012', name: '', date_of_birth: '', address: '' });

  // Blank optional fields are omitted rather than invented.
  const onlyRef = buildIdentityPayload('aadhaar', partial);
  assert.deepEqual(onlyRef, { ok: true, fields: { masked_reference: 'XXXX XXXX 9012' } });

  // Manual correction normalizes DOB and trims values.
  const validA = buildIdentityPayload('aadhaar', {
    last4: '4321',
    name: '  Asha Kulkarni  ',
    date_of_birth: '12-05-1990',
    address: '14 Market Road, Pune 411001',
  });
  assert.deepEqual(validA, {
    ok: true,
    fields: {
      masked_reference: 'XXXX XXXX 4321',
      name: 'Asha Kulkarni',
      date_of_birth: '12/05/1990',
      address: '14 Market Road, Pune 411001',
    },
  });

  // PAN ignores address and accepts year-only DOB.
  const validP = buildIdentityPayload('pan', {
    last4: '1234',
    name: 'Priya Patil',
    date_of_birth: '1992',
    address: 'Ignored on PAN',
  });
  assert.deepEqual(validP, {
    ok: true,
    fields: {
      masked_reference: 'XXXXX1234X',
      name: 'Priya Patil',
      date_of_birth: '1992',
    },
  });

  // Reject unmasked/invalid inputs.
  assert.equal(buildIdentityPayload('aadhaar', { ...partial, last4: '123456789012' }).ok, false);
  assert.equal(buildIdentityPayload('aadhaar', { ...partial, last4: '12' }).ok, false);
  assert.equal(buildIdentityPayload('aadhaar', { ...partial, name: 'Asha 99' }).ok, false);
  assert.equal(buildIdentityPayload('aadhaar', { ...partial, date_of_birth: '31/02/1990' }).ok, false);
  assert.equal(buildIdentityPayload('aadhaar', { ...partial, address: '1234 5678 9012 Pune' }).ok, false);
  assert.equal(buildIdentityPayload('aadhaar', { ...partial, address: 'a@b.com' }).ok, false);
});

test('scanErrorKey maps structured backend OCR errors', () => {
  for (const code of ['UNREADABLE_IMAGE', 'WRONG_DOCUMENT_TYPE', 'UNMARKED_SAMPLE', 'OCR_TIMEOUT', 'OCR_UNAVAILABLE', 'UPLOAD_TOO_LARGE', 'INVALID_UPLOAD', 'STALE']) {
    assert.equal(scanErrorKey(new ApiRequestError(code, 422, 'msg')), code);
  }
  assert.equal(scanErrorKey(Error('CAMERA')), 'CAMERA');
  assert.equal(scanErrorKey(Error('GALLERY')), 'GALLERY');
  assert.equal(scanErrorKey(Error('SOMETHING_ELSE')), 'GENERIC');
});

test('api client scan, confirmDocument, and deleteDocument preserve metadata and owner headers', async t => {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    calls.push({ url, ...init });
    const path = new URL(url).pathname;
    if (path === '/health') return Response.json({ status: 'ready', synthetic_only: true });
    if (path.endsWith('/login')) return Response.json({ access_token: 'tok-a', token_type: 'bearer', role: 'founder', mode: 'live' });
    if (path.endsWith('/founder')) return Response.json({ mode: 'live', founder_id: 'f-a', profile_revision: 0, confirmed_fields: {} });
    if (path.endsWith('/documents/scan')) return Response.json({
      mode: 'live', scan_id: 'scan-1', document_type: 'aadhaar', confirmation_state: 'proposed',
      masked_reference: 'XXXX XXXX 9012', proposed_fields: { masked_reference: 'XXXX XXXX 9012' },
      missing_fields: ['name', 'date_of_birth', 'address'], warnings: ['PARTIAL_EXTRACTION'],
    });
    if (path.endsWith('/documents/scan-1/confirm')) return Response.json({
      mode: 'live', scan_id: 'scan-1', confirmation_state: 'confirmed',
      masked_reference: 'XXXX XXXX 9012', fields: { masked_reference: 'XXXX XXXX 9012', name: 'Asha' },
    });
    if (path.endsWith('/documents/scan-1') && init.method === 'DELETE') return new Response(null, { status: 204 });
    return new Response(null, { status: 204 });
  });
  const client = await signIn('https://demo.invalid', 'password', 'alice');
  const scanned = await client.scan('aadhaar', new Blob(['x'], { type: 'image/jpeg' }));
  assert.deepEqual(scanned.missing_fields, ['name', 'date_of_birth', 'address']);
  assert.deepEqual(scanned.warnings, ['PARTIAL_EXTRACTION']);
  const confirmed = await client.confirmDocument(scanned, { masked_reference: 'XXXX XXXX 9012', name: 'Asha' });
  assert.equal(confirmed.confirmation_state, 'confirmed');
  assert.equal(confirmed.fields.name, 'Asha');
  await client.deleteDocument('scan-1');
  assert.equal(calls.at(-1).headers.Authorization, 'Bearer tok-a');
  await client.logout();
});

const scannerSource = readFileSync(new URL('../src/DocumentScanner.tsx', import.meta.url), 'utf8');
const compiled = ts.transpileModule(scannerSource, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
}).outputText;

function mountScanner(props, overrides = {}) {
  const slots = [];
  let cursor = 0, language = 'en', tree;
  const pendingEffects = [];
  const equal = (a, b) => a && b && a.length === b.length && a.every((v, i) => v === b[i]);
  const react = {
    useState(initial) {
      const i = cursor++;
      if (!(i in slots)) slots[i] = typeof initial === 'function' ? initial() : initial;
      return [slots[i], value => { slots[i] = typeof value === 'function' ? value(slots[i]) : value; }];
    },
    useRef(value) { const i = cursor++; return slots[i] ??= { current: value }; },
    useCallback: (fn) => fn,
    useEffect(fn, deps) {
      const i = cursor++;
      const prev = slots[i];
      if (!prev || !equal(prev.deps, deps)) {
        pendingEffects.push(() => { prev?.cleanup?.(); slots[i] = { deps, cleanup: fn() }; });
      }
    },
  };
  const jsx = (type, p) => ({ type, props: p });
  const exports = {};
  const modules = {
    react,
    'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'Fragment' },
    'react-native': { Alert: { alert() {} }, Image: 'Image', Platform: { OS: 'android' }, Text: 'Text', TextInput: 'TextInput', View: 'View' },
    './ui': {
      Button: 'Button', Card: 'Card', Feedback: 'Feedback', colors: {},
      useLabel: () => (mr, en, hi) => ({ mr, en, hi })[language],
    },
    './services/api': { formatErrorTag },
    './services/documentFiles': {
      pickDocumentImage: overrides.pickDocumentImage ?? (async () => ({ uri: 'file:///cache/p.jpg', width: 100, height: 100 })),
      removeCopy: overrides.removeCopy ?? (() => {}),
      uploadDocumentImage: overrides.uploadDocumentImage ?? (async () => ({ scan_id: 's1', document_type: 'aadhaar', confirmation_state: 'proposed', fields: { masked_reference: 'XXXX XXXX 9012' }, missing_fields: ['name', 'date_of_birth', 'address'], warnings: ['PARTIAL_EXTRACTION'] })),
    },
    './services/documentReview': { buildIdentityPayload, draftFromScan, scanErrorKey },
    '../assets/ankur-sprout.png': 'ankur-sprout.png',
  };
  vm.runInNewContext(compiled, { exports, require: key => modules[key] });
  function render() {
    cursor = 0;
    tree = exports.DocumentScanner(props);
    while (pendingEffects.length) pendingEffects.shift()();
  }
  function nodes(node) {
    if (!node || typeof node !== 'object') return [];
    if (Array.isArray(node)) return node.flatMap(n => nodes(n));
    return [node, ...nodes(node.props?.children ?? null)];
  }
  return {
    render,
    nodes: () => nodes(tree),
    text: () => JSON.stringify(tree),
    language: value => { language = value; },
    button: title => nodes(tree).find(n => n.type === 'Button' && n.props.title === title)?.props,
    input: label => nodes(tree).find(n => n.type === 'TextInput' && n.props.accessibilityLabel === label)?.props,
  };
}
const settle = () => new Promise(resolve => setImmediate(resolve));

test('DocumentScanner preview, retake, scan, manual edit, confirm, discard, and EN/HI/MR UI', async () => {
  const removed = [];
  let changed = 0, confirmedFields = null, failScan = false;
  const client = {
    documents: async () => [],
    confirmDocument: async (scan, fields) => {
      confirmedFields = fields;
      return { ...scan, confirmation_state: 'confirmed', fields };
    },
    deleteDocument: async () => {},
  };
  const ui = mountScanner(
    { client, onRecordsChanged: () => { changed++; } },
    {
      removeCopy: uri => removed.push(uri),
      uploadDocumentImage: async () => {
        if (failScan) throw new ApiRequestError('WRONG_DOCUMENT_TYPE', 422, 'mismatch');
        return {
          scan_id: 's1', document_type: 'aadhaar', confirmation_state: 'proposed',
          fields: { masked_reference: 'XXXX XXXX 9012' },
          missing_fields: ['name', 'date_of_birth', 'address'], warnings: ['PARTIAL_EXTRACTION'],
        };
      },
    },
  );
  ui.render(); await settle(); ui.render();
  assert.ok(ui.button('Aadhaar'));
  assert.ok(ui.button('PAN'));

  // Multilingual labels.
  ui.language('hi'); ui.render(); assert.ok(ui.button('पैन')); assert.ok(ui.button('फ़ोटो लें'));
  ui.language('mr'); ui.render(); assert.ok(ui.button('पॅन')); assert.ok(ui.button('फोटो घ्या'));
  ui.language('en'); ui.render();

  // Preview and retake deletes temp copy.
  await ui.button('Choose from gallery').onPress(); ui.render();
  assert.ok(ui.button('Scan document'));
  ui.button('Retake / Cancel').onPress(); ui.render();
  assert.ok(removed.includes('file:///cache/p.jpg'));

  // Wrong document type surfaces localized message.
  failScan = true;
  await ui.button('Choose from gallery').onPress(); ui.render();
  await ui.button('Scan document').onPress(); ui.render();
  assert.match(ui.text(), /Selected document type does not match/);

  // Valid scan -> review -> manual correction -> confirm -> triggers checklist refresh.
  failScan = false;
  await ui.button('Choose from gallery').onPress(); ui.render();
  await ui.button('Scan document').onPress(); ui.render();
  assert.equal(changed, 1);
  assert.match(ui.text(), /Could not read:/);
  ui.input('Name').onChangeText('Asha Kulkarni');
  ui.input('Date of birth').onChangeText('12/05/1990');
  ui.render();
  await ui.button('Confirm reviewed details').onPress(); ui.render();
  assert.deepEqual(confirmedFields, {
    masked_reference: 'XXXX XXXX 9012',
    name: 'Asha Kulkarni',
    date_of_birth: '12/05/1990',
  });
  assert.equal(changed, 2);
});
