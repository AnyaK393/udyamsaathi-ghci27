import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { signIn } from '../src/services/api.ts';

function walk(dir) {
  const files = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) files.push(...walk(full));
    else if (/\.(ts|tsx|js|jsx)$/.test(entry)) files.push(full);
  }
  return files;
}

test('mobile source contains no secrets, ngrok references, or hardcoded localhost/LAN backend URLs', () => {
  const srcRoot = new URL('../src', import.meta.url).pathname;
  const forbidden = [
    'GEMINI_API_KEY',
    'SARVAM_API_KEY',
    'GROQ_API_KEY',
    'ALLOW_PAID_API',
    'ngrok',
    '192.168.',
    '10.0.2.',
    'http://localhost',
    'http://127.0.0.1',
  ];
  for (const file of walk(srcRoot)) {
    const content = readFileSync(file, 'utf8');
    for (const token of forbidden) {
      assert.equal(content.includes(token), false, `Found forbidden token "${token}" in ${file}`);
    }
  }
});

test('api client normalizes trailing slash and rejects insecure/unavailable hosted origins', async t => {
  const urls = [];
  t.mock.method(globalThis, 'fetch', async (url) => {
    urls.push(String(url));
    if (String(url).endsWith('/health')) return new Response(null, { status: 503 });
    return new Response(null, { status: 503 });
  });

  await assert.rejects(() => signIn('http://insecure.example', 'pw', 'sunita'), /HTTPS/);
  await assert.rejects(() => signIn('https://user:pass@example.com', 'pw', 'sunita'), /HTTPS/);
  await assert.rejects(() => signIn('https://example.com/?x=1', 'pw', 'sunita'), /HTTPS/);
  await assert.rejects(() => signIn('https://ankur.up.railway.app///', 'pw', 'sunita'));
  assert.equal(urls[0], 'https://ankur.up.railway.app/health');
});
