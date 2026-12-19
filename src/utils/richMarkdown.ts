import katex from 'katex';

/**
 * Safely renders inline Markdown (**bold**, *italic*, `code`, $math$) into real DOM nodes
 * using createElement + textContent (no raw HTML injection).
 */
function appendInlineMarkdownNodes(parent: Node, rawText: string, doc: Document): void {
  let i = 0;
  let buffer = '';

  const flush = () => {
    if (buffer) {
      parent.appendChild(doc.createTextNode(buffer));
      buffer = '';
    }
  };

  while (i < rawText.length) {
    // Bold **...**
    if (rawText.startsWith('**', i)) {
      const closeIdx = rawText.indexOf('**', i + 2);
      if (closeIdx > i + 2) {
        flush();
        const strong = doc.createElement('strong');
        appendInlineMarkdownNodes(strong, rawText.slice(i + 2, closeIdx), doc);
        parent.appendChild(strong);
        i = closeIdx + 2;
        continue;
      }
    }

    // Italic *...*
    if (rawText[i] === '*' && rawText[i + 1] !== '*' && rawText[i + 1] !== ' ') {
      const closeIdx = rawText.indexOf('*', i + 1);
      if (closeIdx > i + 1) {
        flush();
        const em = doc.createElement('em');
        appendInlineMarkdownNodes(em, rawText.slice(i + 1, closeIdx), doc);
        parent.appendChild(em);
        i = closeIdx + 1;
        continue;
      }
    }

    // Inline code `...`
    if (rawText[i] === '`') {
      const closeIdx = rawText.indexOf('`', i + 1);
      if (closeIdx > i + 1) {
        flush();
        const code = doc.createElement('code');
        code.textContent = rawText.slice(i + 1, closeIdx);
        code.className =
          'rounded bg-black/5 dark:bg-white/10 px-1 py-0.5 font-mono text-[12px] text-[#DE4C3A] dark:text-[#FCA5A5]';
        parent.appendChild(code);
        i = closeIdx + 1;
        continue;
      }
    }

    // Inline math $...$
    if (rawText[i] === '$' && rawText[i + 1] !== '$') {
      const closeIdx = rawText.indexOf('$', i + 1);
      if (closeIdx > i + 1 && !rawText.slice(i + 1, closeIdx).includes('\n')) {
        flush();
        const expr = rawText.slice(i + 1, closeIdx);
        parent.appendChild(createMathChipElement(doc, expr, false));
        i = closeIdx + 1;
        continue;
      }
    }

    buffer += rawText[i];
    i += 1;
  }

  flush();
}

export function createMathChipElement(
  doc: Document,
  expression: string,
  displayMode = false
): HTMLElement {
  const el = doc.createElement(displayMode ? 'div' : 'span');
  el.setAttribute('data-math', expression);
  el.setAttribute('data-display', displayMode ? 'true' : 'false');
  el.setAttribute('contenteditable', 'false');
  el.title = `Rumus: ${expression}`;
  el.className = displayMode
    ? 'my-2 rounded-lg bg-[#F5F6F8] dark:bg-[#24262B] px-3 py-2 text-center select-none overflow-x-auto'
    : 'inline-block align-baseline rounded bg-[#DE4C3A]/8 dark:bg-[#DE4C3A]/15 px-1.5 py-0.5 mx-0.5 select-none';

  try {
    katex.render(expression, el, {
      displayMode,
      throwOnError: false,
      strict: false,
    });
  } catch {
    el.textContent = expression;
  }
  return el;
}

/**
 * Populates a contentEditable element from stored Markdown safely (no innerHTML parsing).
 */
export function populateRichEditorFromMarkdown(editor: HTMLElement, markdown: string): void {
  const doc = editor.ownerDocument;
  while (editor.firstChild) {
    editor.removeChild(editor.firstChild);
  }

  const normalized = (markdown || '').replace(/\r\n/g, '\n');
  if (!normalized.trim()) {
    return;
  }

  const lines = normalized.split('\n');
  let activeList: HTMLUListElement | HTMLOListElement | null = null;
  let activeListType: 'ul' | 'ol' | null = null;

  const closeList = () => {
    activeList = null;
    activeListType = null;
  };

  let i = 0;
  while (i < lines.length) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    // Display math block $$...$$
    if (trimmed.startsWith('$$')) {
      closeList();
      if (trimmed.endsWith('$$') && trimmed.length > 4) {
        const expr = trimmed.slice(2, -2).trim();
        editor.appendChild(createMathChipElement(doc, expr, true));
        i += 1;
        continue;
      }
      const mathLines: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().endsWith('$$')) {
        mathLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) {
        const closing = lines[i].trim().replace(/\$\$$/, '');
        if (closing) mathLines.push(closing);
      }
      editor.appendChild(createMathChipElement(doc, mathLines.join('\n').trim(), true));
      i += 1;
      continue;
    }

    // Fenced code block
    if (trimmed.startsWith('```')) {
      closeList();
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i += 1;
      }
      const pre = doc.createElement('pre');
      const code = doc.createElement('code');
      code.textContent = codeLines.join('\n');
      pre.appendChild(code);
      editor.appendChild(pre);
      i += 1;
      continue;
    }

    if (!trimmed) {
      closeList();
      const p = doc.createElement('p');
      p.appendChild(doc.createElement('br'));
      editor.appendChild(p);
      i += 1;
      continue;
    }

    // Headings
    const h3 = trimmed.match(/^###\s+(.*)$/);
    if (h3) {
      closeList();
      const el = doc.createElement('h3');
      appendInlineMarkdownNodes(el, h3[1], doc);
      editor.appendChild(el);
      i += 1;
      continue;
    }

    const h2 = trimmed.match(/^##\s+(.*)$/);
    if (h2) {
      closeList();
      const el = doc.createElement('h2');
      appendInlineMarkdownNodes(el, h2[1], doc);
      editor.appendChild(el);
      i += 1;
      continue;
    }

    const h1 = trimmed.match(/^#\s+(.*)$/);
    if (h1) {
      closeList();
      const el = doc.createElement('h2');
      appendInlineMarkdownNodes(el, h1[1], doc);
      editor.appendChild(el);
      i += 1;
      continue;
    }

    // Blockquote
    const quote = trimmed.match(/^>\s*(.*)$/);
    if (quote) {
      closeList();
      const bq = doc.createElement('blockquote');
      appendInlineMarkdownNodes(bq, quote[1], doc);
      editor.appendChild(bq);
      i += 1;
      continue;
    }

    // Unordered list
    const ulMatch = trimmed.match(/^[-*]\s+(.*)$/);
    if (ulMatch) {
      if (activeListType !== 'ul' || !activeList) {
        activeList = doc.createElement('ul');
        activeListType = 'ul';
        editor.appendChild(activeList);
      }
      const li = doc.createElement('li');
      appendInlineMarkdownNodes(li, ulMatch[1], doc);
      activeList.appendChild(li);
      i += 1;
      continue;
    }

    // Ordered list
    const olMatch = trimmed.match(/^\d+\.\s+(.*)$/);
    if (olMatch) {
      if (activeListType !== 'ol' || !activeList) {
        activeList = doc.createElement('ol');
        activeListType = 'ol';
        editor.appendChild(activeList);
      }
      const li = doc.createElement('li');
      appendInlineMarkdownNodes(li, olMatch[1], doc);
      activeList.appendChild(li);
      i += 1;
      continue;
    }

    // Normal paragraph
    closeList();
    const p = doc.createElement('p');
    appendInlineMarkdownNodes(p, rawLine, doc);
    editor.appendChild(p);
    i += 1;
  }
}

function serializeInlineNode(node: Node): string {
  if (node.nodeType === 3) {
    return (node.textContent || '').replace(/\u00a0/g, ' ');
  }
  if (node.nodeType !== 1) return '';

  const el = node as HTMLElement;
  const tag = el.tagName.toLowerCase();

  if (el.hasAttribute('data-math')) {
    const expr = el.getAttribute('data-math') || '';
    const isDisplay = el.getAttribute('data-display') === 'true';
    return isDisplay ? `$$${expr}$$` : `$${expr}$`;
  }

  if (tag === 'br') return '\n';

  let inner = '';
  for (const child of Array.from(el.childNodes)) {
    inner += serializeInlineNode(child);
  }

  if (!inner) return '';

  const fontWeight = el.style?.fontWeight || '';
  const isBoldStyle = fontWeight === 'bold' || parseInt(fontWeight, 10) >= 600;
  const isItalicStyle = el.style?.fontStyle === 'italic';

  if (tag === 'strong' || tag === 'b' || (tag === 'span' && isBoldStyle)) {
    const trimmed = inner.trim();
    if (!trimmed) return inner;
    const lead = inner.match(/^\s*/)?.[0] || '';
    const trail = inner.match(/\s*$/)?.[0] || '';
    return `${lead}**${trimmed}**${trail}`;
  }

  if (tag === 'em' || tag === 'i' || (tag === 'span' && isItalicStyle)) {
    const trimmed = inner.trim();
    if (!trimmed) return inner;
    const lead = inner.match(/^\s*/)?.[0] || '';
    const trail = inner.match(/\s*$/)?.[0] || '';
    return `${lead}*${trimmed}*${trail}`;
  }

  if (tag === 'code') {
    return `\`${inner}\``;
  }

  return inner;
}

function serializeBlockChildren(container: HTMLElement): string[] {
  const lines: string[] = [];

  for (const child of Array.from(container.childNodes)) {
    if (child.nodeType === 3) {
      const txt = (child.textContent || '').replace(/\u00a0/g, ' ');
      if (txt.trim()) {
        lines.push(txt.trimEnd());
      }
      continue;
    }
    if (child.nodeType !== 1) continue;

    const el = child as HTMLElement;
    const tag = el.tagName.toLowerCase();

    if (el.hasAttribute('data-math') && el.getAttribute('data-display') === 'true') {
      lines.push(`$$${el.getAttribute('data-math') || ''}$$`);
      continue;
    }

    if (tag === 'h1' || tag === 'h2') {
      const txt = Array.from(el.childNodes).map(serializeInlineNode).join('').trim();
      if (txt) lines.push(`## ${txt}`);
      continue;
    }

    if (tag === 'h3' || tag === 'h4') {
      const txt = Array.from(el.childNodes).map(serializeInlineNode).join('').trim();
      if (txt) lines.push(`### ${txt}`);
      continue;
    }

    if (tag === 'blockquote') {
      const txt = Array.from(el.childNodes).map(serializeInlineNode).join('').trim();
      if (txt) {
        for (const qLine of txt.split('\n')) {
          lines.push(`> ${qLine.trim()}`);
        }
      }
      continue;
    }

    if (tag === 'ul') {
      for (const li of Array.from(el.children)) {
        if (li.tagName.toLowerCase() === 'li') {
          const txt = Array.from(li.childNodes).map(serializeInlineNode).join('').trim();
          if (txt) lines.push(`- ${txt}`);
        }
      }
      continue;
    }

    if (tag === 'ol') {
      let n = 1;
      for (const li of Array.from(el.children)) {
        if (li.tagName.toLowerCase() === 'li') {
          const txt = Array.from(li.childNodes).map(serializeInlineNode).join('').trim();
          if (txt) {
            lines.push(`${n}. ${txt}`);
            n += 1;
          }
        }
      }
      continue;
    }

    if (tag === 'pre') {
      const codeText = el.textContent || '';
      lines.push(`\`\`\`\n${codeText}\n\`\`\``);
      continue;
    }

    if (tag === 'br') {
      lines.push('');
      continue;
    }

    // p / div / fallback
    const inner = Array.from(el.childNodes).map(serializeInlineNode).join('');
    // Strip single lone trailing newline created by <br> in empty paragraphs
    const cleaned = inner === '\n' ? '' : inner.replace(/\n$/, '');
    lines.push(cleaned);
  }

  return lines;
}

/**
 * Serializes a contentEditable element cleanly back to Markdown for storage,
 * AssistantMarkdown preview, and Google Docs export.
 */
export function serializeRichEditorToMarkdown(editor: HTMLElement): string {
  const lines = serializeBlockChildren(editor);
  // Collapse excessive trailing empty lines while keeping normal paragraph breaks
  while (lines.length > 0 && lines[lines.length - 1].trim() === '') {
    lines.pop();
  }
  return lines.join('\n').replace(/\n{3,}/g, '\n\n');
}
