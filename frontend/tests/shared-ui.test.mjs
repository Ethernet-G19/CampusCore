import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import test from 'node:test';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const { createElement: h } = require('react');
const { renderToStaticMarkup: render } = require('react-dom/server');

function load(name) {
  const module = { exports: {} };
  const file = path.resolve('src/components/common', `${name}.tsx`);
  const { outputText } = ts.transpileModule(readFileSync(file, 'utf8'), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
    },
  });
  const resolve = dependency => dependency.startsWith('./') ? load(dependency.slice(2)) : require(dependency);
  new Function('require', 'module', 'exports', outputText)(resolve, module, module.exports);
  return module.exports;
}

const { Button, ButtonLink } = load('Button');
const { Field } = load('Field');
const { PageHeader } = load('PageHeader');
const { StatusBanner } = load('StatusBanner');

test('shared actions expose native button and link semantics', () => {
  assert.match(render(h(Button, null, 'Save draft')), /^<button type="button" class="[^"]*ui-button-primary/);
  const iconButton = render(h(Button, { type: 'submit', variant: 'ghost', iconOnly: true, disabled: true, 'aria-label': 'Save' }));
  assert.match(iconButton, /type="submit"/);
  assert.match(iconButton, / disabled=""/);
  assert.match(iconButton, /aria-label="Save"/);
  assert.match(iconButton, /ui-button-ghost ui-button-icon/);
  const link = render(h(ButtonLink, { href: '/dashboard/notices', variant: 'secondary' }, 'Noticeboard'));
  assert.match(link, /^<a /);
  assert.match(link, /href="\/dashboard\/notices"/);
  assert.match(link, /ui-focus ui-button-secondary/);
});

test('Field associates its label, error, hint and existing descriptions with the native control', () => {
  const field = render(h(Field, { label: 'Title', hint: 'Use a short title.', error: 'Enter a title.' },
    h('input', { id: 'title', required: true, 'aria-describedby': 'extra-help' })));
  assert.match(field, /<label for="title"/);
  assert.match(field, /aria-describedby="title-error title-hint extra-help"/);
  assert.match(field, /aria-invalid="true"/);
  assert.match(field, /id="title-error"[^>]*>Enter a title\.<\/p>/);
  assert.match(field, /id="title-hint"[^>]*>Use a short title\.<\/p>/);
  assert.match(field, /<input[^>]*required=""/);

  const generated = render(h('div', null,
    h(Field, { label: 'Category' }, h('select', null, h('option', null, 'General'))),
    h(Field, { label: 'Notes' }, h('textarea'))));
  const ids = [...generated.matchAll(/<label for="([^"]+)"/g)].map(match => match[1]);
  assert.equal(new Set(ids).size, 2);
  assert.ok(generated.includes(`id="${ids[0]}"`));
  assert.ok(generated.includes(`id="${ids[1]}"`));
  assert.doesNotMatch(generated, /aria-invalid|aria-describedby/);
});

test('StatusBanner keeps polite and assertive regions available for updates', () => {
  const emptyRegion = /<div role="status" aria-atomic="true"><\/div><div role="alert" aria-atomic="true"><\/div>/;
  assert.match(render(h(StatusBanner, { state: null })), emptyRegion);
  for (const kind of ['success', 'loading', 'empty']) {
    const banner = render(h(StatusBanner, { state: { kind, message: 'Status details' } }));
    assert.match(banner, /role="status"[^>]*>.*Status details.*role="alert"[^>]*><\/div>/);
  }
  const error = render(h(StatusBanner, {
    state: { kind: 'error', message: 'Load failed', action: h(Button, null, 'Retry') },
  }));
  assert.match(error, /role="status"[^>]*><\/div><div role="alert"[^>]*>.*Load failed/);
  assert.match(error, /<\/div><\/div><div class="mt-4"><button[^>]*>Retry<\/button>/);
});

test('PageHeader renders a single page title and keeps secondary text out of the heading', () => {
  const heading = render(h(PageHeader, { eyebrow: 'Workspace', title: 'Home', description: 'Latest updates' }));
  assert.match(heading, /<h1[^>]*>Home<\/h1>/);
  assert.equal((heading.match(/<h1/g) || []).length, 1);
  assert.match(heading, /<p[^>]*>Latest updates<\/p>/);
});
