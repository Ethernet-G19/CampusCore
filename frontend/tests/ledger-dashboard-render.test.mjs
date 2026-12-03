import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

function load(file) {
  const filename = path.resolve(file), mod = { exports: {} };
  const code = ts.transpileModule(readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020,
      jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  }).outputText;
  new Function('require', 'module', 'exports', code)((name) => {
    if (name === 'next/link') return ({ href, children, ...props }) => React.createElement('a', { href, ...props }, children);
    if (name === '@/services/api') return { ApiError: class ApiError extends Error {} };
    if (name === '@/services/ledgerService') return { getLedgerContext(){}, getLedgerEntries(){}, getLedgerSummary(){} };
    if (name === './EntryModal' || name === './ReversalModal' || name === './ReceiptModal') return () => null;
    if (name.startsWith('@/')) return load(path.resolve('src', name.slice(2)) + '.tsx');
    if (name.startsWith('.')) return load(path.resolve(path.dirname(filename), name) + '.tsx');
    return require(name);
  }, mod, mod.exports);
  return mod.exports;
}

const Dashboard = load('src/components/ledger/LedgerDashboardImproved.tsx').default;

test('Student dashboard renders read-only heading and hides write and scope controls', () => {
  const html = renderToStaticMarkup(React.createElement(Dashboard, { role: 'STUDENT' }));
  assert.match(html, /Financial Ledger — Read Only/);
  assert.match(html, /Assigned ledger/);
  assert.doesNotMatch(html, />Add entry</);
  assert.doesNotMatch(html, />Reverse/);
  assert.doesNotMatch(html, /Select authorized ledger/);
});
