import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const source = readFileSync(new URL('../src/services/batchPayload.ts', import.meta.url), 'utf8');
const js = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 },
}).outputText;
const dir = mkdtempSync(path.join(tmpdir(), 'batch-payload-'));
const file = path.join(dir, 'batchPayload.mjs');
writeFileSync(file, js);
const { updateBatchNumberPayload } = await import(pathToFileURL(file).href);

const body = (batchNumber) => JSON.parse(JSON.stringify({ name: 'B24', year: '2024', batchNumber }));

test('legacy update omitting batchNumber sends no batchNumber key', () => {
  assert.equal('batchNumber' in body(updateBatchNumberPayload(undefined)), false);
});

test('explicit clear (null, blank, whitespace) sends batchNumber: null', () => {
  for (const cleared of [null, '', '   ']) {
    const sent = body(updateBatchNumberPayload(cleared));
    assert.equal('batchNumber' in sent, true);
    assert.equal(sent.batchNumber, null);
  }
});

test('replacement is trimmed and uppercased', () => {
  assert.equal(body(updateBatchNumberPayload(' b26 ')).batchNumber, 'B26');
});

test('batch form sends null (not undefined) when the field is cleared', () => {
  const modal = readFileSync(new URL('../src/components/academic/BatchModal.tsx', import.meta.url), 'utf8');
  assert.match(modal, /batchNumber:\s*trimmedBatchNumber\s*\|\|\s*null/);
  assert.doesNotMatch(modal, /batchNumber:\s*trimmedBatchNumber\s*\|\|\s*undefined/);
});