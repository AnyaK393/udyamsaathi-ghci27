import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import { formatErrorTag, signIn } from '../src/services/api.ts';
import { formatTtsError, ttsCacheKey } from '../src/services/tts.ts';

const sampleGuides = [
  {
    id: 'udyam',
    title: { en: 'Udyam Registration', hi: 'उद्यम पंजीकरण', mr: 'उद्यम नोंदणी' },
    summary: { en: 'Free MSME registration.', hi: 'निःशुल्क MSME पंजीकरण।', mr: 'विनामूल्य MSME नोंदणी.' },
    applicability: { en: 'Applies to micro enterprises.', hi: 'सूक्ष्म उद्यमों के लिए।', mr: 'सूक्ष्म उद्योगांसाठी.' },
    fee_note: { en: 'Official portal is ₹0.', hi: 'आधिकारिक पोर्टल ₹0 है।', mr: 'अधिकृत पोर्टल ₹0 आहे.' },
    source_url: 'https://udyamregistration.gov.in/',
    source_label: { en: 'Open official Udyam portal', hi: 'उद्यम पोर्टल खोलें', mr: 'उद्यम पोर्टल उघडा' },
    checked_on: '2027-01-01',
    requirements: [{ en: 'Aadhaar linked mobile', hi: 'आधार मोबाइल', mr: 'आधार मोबाइल' }],
    available_info: [{ en: 'Founder name: Sunita', hi: 'नाम: Sunita', mr: 'नाव: Sunita' }],
    missing_info: [{ en: 'NIC code', hi: 'NIC कोड', mr: 'NIC कोड' }],
    steps: [
      { id: 'u1', text: { en: 'Open portal', hi: 'पोर्टल खोलें', mr: 'पोर्टल उघडा' } },
      { id: 'u2', text: { en: 'Submit OTP', hi: 'OTP भरें', mr: 'OTP भरा' } },
    ],
    spoken_text: {
      en: 'Udyam Registration. Free MSME registration. 1. Open portal. 2. Submit OTP.',
      hi: 'उद्यम पंजीकरण। निःशुल्क MSME पंजीकरण। 1. पोर्टल खोलें। 2. OTP भरें।',
      mr: 'उद्यम नोंदणी. विनामूल्य MSME नोंदणी. 1. पोर्टल उघडा. 2. OTP भरा.',
    },
    progress: { completed_steps: [], completed_count: 0, total_steps: 2, status: 'not_started', updated_at: null },
    sheet_download_path: '/api/v1/documents/guidance/udyam/sheet',
  },
  {
    id: 'shop_act',
    title: { en: 'Maharashtra Shop Act', hi: 'महाराष्ट्र शॉप एक्ट', mr: 'महाराष्ट्र शॉप अ‍ॅक्ट' },
    summary: { en: 'Intimation or registration.', hi: 'सूचना या पंजीकरण।', mr: 'सूचना किंवा नोंदणी.' },
    applicability: { en: 'Form F intimation.', hi: 'फ़ॉर्म F सूचना।', mr: 'फॉर्म F सूचना.' },
    fee_note: { en: 'Check Aaple Sarkar.', hi: 'आपले सरकार जाँचें।', mr: 'आपले सरकार तपासा.' },
    source_url: 'https://aaplesarkar.mahaonline.gov.in/',
    source_label: { en: 'Open Aaple Sarkar portal', hi: 'आपले सरकार खोलें', mr: 'आपले सरकार उघडा' },
    checked_on: '2027-01-01',
    requirements: [{ en: 'Marathi signboard photo', hi: 'मराठी नामपट्टी फ़ोटो', mr: 'मराठी नामफलक फोटो' }],
    available_info: [],
    missing_info: [{ en: 'Establishment photo', hi: 'दुकान फ़ोटो', mr: 'जागेचा फोटो' }],
    steps: [{ id: 's1', text: { en: 'Log in', hi: 'लॉग इन', mr: 'लॉग इन' } }],
    spoken_text: { en: 'Shop Act complete guide.', hi: 'शॉप एक्ट पूरा निर्देश।', mr: 'शॉप अ‍ॅक्ट पूर्ण सूचना.' },
    progress: { completed_steps: [], completed_count: 0, total_steps: 1, status: 'not_started', updated_at: null },
    sheet_download_path: '/api/v1/documents/guidance/shop_act/sheet',
  },
];

test('guidance API loads guides, saves progress, and validates reference sheet PDF', async t => {
  let badPdf = false;
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    const path = new URL(url).pathname;
    if (path === '/health') return Response.json({ status: 'ready', synthetic_only: true });
    if (path.endsWith('/login')) return Response.json({ access_token: 'tok-g', token_type: 'bearer', role: 'founder', mode: 'live' });
    if (path.endsWith('/founder')) return Response.json({ mode: 'live', founder_id: 'f-1', profile_revision: 0, confirmed_fields: {} });
    if (path === '/api/v1/documents/guidance') return Response.json({ mode: 'live', guides: sampleGuides });
    if (path.endsWith('/progress')) {
      return Response.json({ mode: 'live', guide: { ...sampleGuides[0], progress: { completed_steps: ['u1'], completed_count: 1, total_steps: 2, status: 'in_progress', updated_at: 100 } } });
    }
    if (path.endsWith('/sheet')) {
      if (badPdf) return new Response('oops', { headers: { 'content-type': 'text/plain' } });
      return new Response(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]), { headers: { 'content-type': 'application/pdf' } });
    }
    return new Response(null, { status: 204 });
  });

  const client = await signIn('https://demo.invalid', 'password', 'sunita');
  assert.equal((await client.guidance()).length, 2);
  const saved = await client.saveGuidanceProgress('udyam', ['u1']);
  assert.equal(saved.progress.completed_count, 1);
  const pdf = await client.downloadGuidanceSheet('udyam');
  assert.equal(String.fromCharCode(...pdf.slice(0, 5)), '%PDF-');
  badPdf = true;
  await assert.rejects(client.downloadGuidanceSheet('udyam'));
  await client.logout();
});

const source = readFileSync(new URL('../src/GuidanceSection.tsx', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
}).outputText;

function mountGuidance(client, mocks) {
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
    useRef(value) { const i = cursor++; return slots[i] ??= { current: value }; },
    useCallback: fn => fn,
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
    'react-native': {
      Linking: { openURL: mocks.openURL },
      Platform: { OS: 'android' },
      Text: 'Text',
      View: 'View',
    },
    'expo-audio': {
      setAudioModeAsync: async () => {},
      useAudioPlayer: () => mocks.player,
      useAudioPlayerStatus: () => ({ playing: mocks.playing() }),
    },
    'expo-file-system': {
      File: class FakeFile {
        constructor(base, name) { this.uri = typeof base === 'string' ? base : `file:///cache/${name}`; this.exists = false; }
        write() { this.exists = true; }
        delete() { this.exists = false; }
      },
      Paths: { cache: 'file:///cache' },
    },
    './ui': {
      Button: 'Button', Card: 'Card', Feedback: 'Feedback', colors: {}, Language: {},
      useLabel: () => (mr, en, hi) => ({ mr, en, hi })[language],
    },
    './services/api': { formatErrorTag },
    './services/documentFiles': { showPack: mocks.showPack },
    './services/tts': { formatTtsError, ttsCacheKey },
  };
  vm.runInNewContext(compiled, { exports, require: key => modules[key] });
  function render() {
    cursor = 0;
    tree = exports.GuidanceSection({ client, revision: 0, scanVersion: 0 });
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

test('GuidanceSection switches workflows, persists steps, plays full multilingual TTS, handles errors, opens sheet & portal', async () => {
  const spoken = [];
  const openedUrls = [];
  const packs = [];
  let isPlaying = false;
  let paused = 0;
  let failSpeak = false;
  const client = {
    guidance: async () => sampleGuides,
    saveGuidanceProgress: async (_id, completed_steps) => ({
      ...sampleGuides[0],
      progress: { completed_steps, completed_count: completed_steps.length, total_steps: 2, status: 'in_progress', updated_at: 10 },
    }),
    downloadGuidanceSheet: async () => new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]),
    speak: async (text, lang) => {
      if (failSpeak) throw Error('TTS_QUOTA_EXCEEDED');
      spoken.push({ text, lang });
      return new Uint8Array([1, 2, 3]);
    },
  };
  const mocks = {
    openURL: async url => openedUrls.push(url),
    showPack: async (_b, open, prefix) => packs.push({ open, prefix }),
    playing: () => isPlaying,
    player: {
      pause() { isPlaying = false; paused++; },
      replace() {},
      async seekTo() {},
      play() { isPlaying = true; },
    },
  };

  const ui = mountGuidance(client, mocks);
  ui.render(); await settle(); ui.render();

  // Official portal link.
  await ui.button('Open official Udyam portal').onPress();
  assert.deepEqual(openedUrls, ['https://udyamregistration.gov.in/']);

  // Prefilled & missing data visible.
  assert.match(ui.text(), /Founder name: Sunita/);
  assert.match(ui.text(), /NIC code/);

  // Mark step done persists progress.
  await ui.button('Mark step done').onPress(); ui.render();
  assert.match(ui.text(), /Udyam Registration \(1\/2\)/);

  // Listen sends COMPLETE Marathi script after language switch, then Stop & Replay.
  ui.language('mr'); ui.render();
  await ui.button('ऐका').onPress(); ui.render();
  assert.equal(spoken.at(-1).lang, 'mr');
  assert.match(spoken.at(-1).text, /2\. OTP भरा/);
  ui.button('थांबवा').onPress(); ui.render();
  assert.ok(paused > 0);
  await ui.button('पुन्हा ऐका').onPress();

  // TTS failure shows localized fallback message.
  failSpeak = true;
  ui.language('hi'); ui.render();
  await ui.button('सुनें').onPress(); ui.render();
  assert.match(ui.text(), /Sarvam TTS सीमा समाप्त/);

  // Reference sheet download/share.
  ui.language('en'); ui.render();
  await ui.button('Download / Share reference sheet').onPress();
  assert.deepEqual(packs, [{ open: false, prefix: 'udyamsaathi-udyam-reference' }]);

  // Switch workflow.
  ui.button('Maharashtra Shop Act (0/1)').onPress(); ui.render();
  assert.match(ui.text(), /Form F intimation/);
});
