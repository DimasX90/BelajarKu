import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import { normalizeMathMarkdown } from './assistantMarkdown.ts';

function renderNormalizedMarkdown(raw: string): string {
  const normalized = normalizeMathMarkdown(raw);
  return renderToStaticMarkup(
    React.createElement(
      ReactMarkdown,
      {
        remarkPlugins: [remarkGfm, remarkMath],
        rehypePlugins: [[rehypeKatex, { throwOnError: false, strict: false }]],
      },
      normalized
    )
  );
}

test('normalizeMathMarkdown promotes bare physics subscripts, superscripts, and chemical formulas to KaTeX math', () => {
  const sample =
    'Hubungan V_ef, V_rms, V_m, dan I_ef memenuhi V_ef = V_m / √2, 10^-3, x^2 + y^2, serta CO_2 dan H_2O.';
  const html = renderNormalizedMarkdown(sample);

  assert.match(html, /class="katex"/);
  assert.match(html, /V_\{\\text\{ef\}\}|V_\{\\text\{rms\}\}/);
  assert.match(html, /V_m/);
  assert.match(html, /I_\{\\text\{ef\}\}/);
  assert.match(html, /10\^\{-3\}/);
  assert.match(html, /\\text\{C\}\\text\{O\}_\{2\}/);
  assert.match(html, /\\text\{H\}_\{2\}\\text\{O\}/);
  assert.doesNotMatch(html, /<em>/);
});

test('normalizeMathMarkdown renders complex chemistry formulas, ions, and mhchem \\ce{} macros cleanly', () => {
  const sample =
    'Reaksi Ca(OH)_2 + Al_2(SO_4)_3 menghasilkan ion Fe^{3+}, SO_4^{2-}, NH_4^+, Cl^-, dan \\ce{2H2 + O2 -> 2H2O}.';
  const html = renderNormalizedMarkdown(sample);

  assert.match(html, /\\text\{Ca\}\(\\text\{O\}\\text\{H\}\)\_\{2\}|\\text\{Ca\}\(\\text\{OH\}\)\_\{2\}|\\text\{Ca\}\(/);
  assert.match(html, /\\text\{Al\}_\{2\}\(/);
  assert.match(html, /\^\{3\+\}/);
  assert.match(html, /\^\{2-\}/);
  assert.match(html, /\\text\{Cl\}\^\{-\}/);
  assert.doesNotMatch(html, /#cc0000/);
  assert.doesNotMatch(html, /\(SO_4\)_3/);
  assert.doesNotMatch(html, /\^\{2-\}\$/);
});

test('normalizeMathMarkdown prevents raw **...** delimiters on adjacent punctuation or whitespace', () => {
  const sample = [
    '###Rumus Listrik Bolak-Balik',
    '• **Diketahui:**V_ef = 220 V dan **I_ef = 2 A **.',
    '• **($V_{ef}$):**220 V serta **Nilai $V_m$:**311 V.',
  ].join('\n');

  const html = renderNormalizedMarkdown(sample);

  assert.match(html, /<h3>Rumus Listrik Bolak-Balik<\/h3>/);
  assert.match(html, /<ul>/);
  assert.match(html, /<strong>Diketahui:<\/strong>/);
  assert.match(html, /<strong>.*2 A<\/strong>/);
  assert.doesNotMatch(html, /\*\*/);
});

test('normalizeMathMarkdown preserves code blocks, inline code, and URLs untouched', () => {
  const sample =
    'Gunakan variabel `habit_log` dan `my_var_name` di https://example.com/path_with_underscore?v_ef=1&x^2=4.\n\n```ts\nconst V_ef = V_m / Math.sqrt(2);\n```';
  const html = renderNormalizedMarkdown(sample);

  assert.match(html, /<code>habit_log<\/code>/);
  assert.match(html, /<code>my_var_name<\/code>/);
  assert.match(html, /https:\/\/example\.com\/path_with_underscore\?v_ef=1&amp;x(\^|%5E)2=4/);
  assert.match(html, /const V_ef = V_m \/ Math\.sqrt\(2\);/);
  assert.doesNotMatch(html, /class="katex"/);
});
