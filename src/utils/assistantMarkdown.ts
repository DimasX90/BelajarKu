const PROTECTED_SEGMENT_RE =
  /(```[\s\S]*?```|~~~[\s\S]*?~~~|`[^`\n]+`)/g;

const STANDALONE_MATH_ENV_RE =
  /\\begin\{(align\*?|aligned|equation\*?|gather\*?|cases|pmatrix|bmatrix|vmatrix)\}([\s\S]*?)\\end\{\1\}/g;

const URL_OR_LINK_TARGET_RE =
  /(\]\([^\s)]+\)|https?:\/\/[^\s<>()]+|mailto:[^\s<>()]+)/g;

const TEXT_SUBSCRIPT_WORDS = new Set([
  'ef',
  'eff',
  'rms',
  'max',
  'min',
  'mak',
  'maks',
  'tot',
  'total',
  'avg',
  'rata',
  'awal',
  'akhir',
  'in',
  'out',
  'net',
  'peak',
  'abs',
  'rel',
  'ac',
  'dc',
  'pp',
  'int',
  'ext',
  'ek',
  'ep',
  'em',
]);

const UNIT_BASES = new Set([
  'mm',
  'cm',
  'dm',
  'km',
  'kg',
  'mg',
  'hz',
  'khz',
  'mhz',
  'ghz',
  'ms',
  'ns',
  'us',
  'jam',
  'mnt',
  'dtk',
  'rad',
  'mol',
]);

function formatLatexSubscript(sub: string): string {
  const clean = sub.replace(/^\{|\}$/g, '');
  if (!clean) return sub;
  if (clean.length === 1) return clean;
  if (/^[0-9]+$/.test(clean)) return `{${clean}}`;
  const lower = clean.toLowerCase();
  if (TEXT_SUBSCRIPT_WORDS.has(lower) || /^[A-Za-z]{2,8}$/.test(clean)) {
    return `{\\text{${clean}}}`;
  }
  return `{${clean}}`;
}

function formatLatexSuperscript(sup: string): string {
  const clean = sup.replace(/^\{|\}$/g, '');
  if (!clean) return sup;
  if (clean.length === 1) return clean;
  return `{${clean}}`;
}

function convertSingleChemToken(token: string): string {
  if (/^\((?:aq|s|l|g)\)$/i.test(token)) {
    return `\\text{${token}}`;
  }
  if (token === '+' || token === '=') return token;
  if (token === '^') return '\\uparrow';
  if (token === 'v') return '\\downarrow';

  let work = token;
  let coeff = '';
  const coeffMatch = work.match(/^(\d+(?:\/\d+)?)(?=[A-Za-z(])/);
  if (coeffMatch) {
    coeff = `${coeffMatch[1]}\\,`;
    work = work.slice(coeffMatch[1].length);
  }

  let chargeLatex = '';
  const bracedCharge = work.match(/\^\{([^{}]+)\}$/);
  if (bracedCharge) {
    chargeLatex = `^{${bracedCharge[1]}}`;
    work = work.slice(0, -bracedCharge[0].length);
  } else {
    const caretCharge = work.match(/\^([0-9]*[+-])$/);
    if (caretCharge) {
      chargeLatex = `^{${caretCharge[1]}}`;
      work = work.slice(0, -caretCharge[0].length);
    } else if (/^[A-Z][a-z]?[2-9][+-]$/.test(work)) {
      const m = work.match(/^([A-Z][a-z]?)([2-9][+-])$/)!;
      work = m[1];
      chargeLatex = `^{${m[2]}}`;
    } else if (/[A-Za-z0-9)][+-]$/.test(work) && work.length > 1) {
      chargeLatex = `^{${work.slice(-1)}}`;
      work = work.slice(0, -1);
    }
  }

  const bodyLatex = work
    .replace(/\((aq|s|l|g)\)$/i, '(\\text{$1})')
    .replace(/([A-Za-z)])([0-9]+)/g, '$1_{$2}')
    .replace(/([A-Za-z]+)/g, '\\text{$1}');

  return `${coeff}${bodyLatex}${chargeLatex}`;
}

function expandChemicalMacrosToLatex(body: string): string {
  let out = body.replace(
    /\\ce\{((?:[^{}]|\{[^{}]*\})*)\}/g,
    (_m, inner: string) => {
      const normalizedArrows = inner
        .replace(/\s*(?:<=>|<-->)\s*/g, ' \\rightleftharpoons ')
        .replace(/\s*<->\s*/g, ' \\longleftrightarrow ')
        .replace(/\s*->\s*/g, ' \\longrightarrow ')
        .replace(/\s*<-\s*/g, ' \\longleftarrow ');

      return normalizedArrows
        .split(/(\s+)/)
        .map((part) => {
          if (!part || /^\s+$/.test(part) || part.startsWith('\\')) return part;
          return convertSingleChemToken(part);
        })
        .join('');
    }
  );

  out = out.replace(
    /\\pu\{((?:[^{}]|\{[^{}]*\})*)\}/g,
    (_m, inner: string) =>
      inner
        .trim()
        .replace(/([A-Za-z]+)\^(-?[0-9]+)/g, '\\text{$1}^{$2}')
        .replace(/\b([A-Za-z]+)\b/g, '\\text{$1}')
  );

  return out;
}

/**
 * Normalizes inner LaTeX expressions so multi-char subscripts/superscripts like
 * V_ef, V_rms, 10^-3, and \ce{...} render properly instead of failing or splitting.
 */
export function normalizeLatexBody(body: string): string {
  return expandChemicalMacrosToLatex(body)
    .replace(
      /([A-Za-z0-9}])_([A-Za-z0-9]{2,})(?![A-Za-z0-9_{])/g,
      (_m, base: string, sub: string) => `${base}_${formatLatexSubscript(sub)}`
    )
    .replace(
      /([A-Za-z0-9}])_\{([A-Za-z]{2,8})\}/g,
      (_m, base: string, sub: string) =>
        `${base}_${TEXT_SUBSCRIPT_WORDS.has(sub.toLowerCase()) ? `{\\text{${sub}}}` : `{${sub}}`}`
    )
    .replace(
      /([A-Za-z0-9}\)])\^(-[A-Za-z0-9]+|[A-Za-z0-9]{2,})(?![A-Za-z0-9_{^])/g,
      (_m, base: string, sup: string) => `${base}^${formatLatexSuperscript(sup)}`
    );
}

function normalizeMarkdownStructure(text: string): string {
  let out = text;

  // Convert Unicode bullet lines (• item) to standard Markdown lists
  out = out.replace(/^[ \t]*•[ \t]+/gm, '- ');

  // Ensure ATX headings have a space after # (e.g., ###Heading -> ### Heading)
  out = out.replace(/^([ \t]*#{1,6})([^\s#\n])/gm, '$1 $2');

  // Trim accidental internal spaces inside bold delimiters (** teks ** -> **teks**)
  out = out.replace(
    /(^|[\s(>\[])\*\*[ \t]+([^\s*\n](?:[^*\n]*?[^\s*\n])?)[ \t]*\*\*(?=[\s.,;:!?)\]<-]|$)/gm,
    '$1**$2**'
  );
  out = out.replace(
    /(^|[\s(>\[])\*\*([^\s*\n](?:[^*\n]*?[^\s*\n])?)[ \t]+\*\*(?=[\s.,;:!?)\]<-]|$)/gm,
    '$1**$2**'
  );

  // Fix CommonMark right-flanking punctuation clash: **Diketahui:**V_ef or **($V_{ef}$):**220 -> add space after **
  out = out.replace(
    /(\*\*[^*\n]+?[.,;:!?)}\]$])\*\*([A-Za-z0-9])/g,
    '$1** $2'
  );

  // Fix CommonMark left-flanking clash when bold opens right after word char: Nilai**V_ef** -> Nilai **V_ef**
  out = out.replace(
    /([A-Za-z0-9])\*\*([^\s*\n][^*\n]*?\*\*)/g,
    '$1 **$2'
  );

  return out;
}

const DIATOMIC_MOLECULES = new Set(['H_2', 'O_2', 'N_2', 'F_2', 'Cl_2', 'Br_2', 'I_2']);

function formatChemicalTokenToLatex(match: string): string {
  // Replace element symbols (1-2 letters) and subscripts/charges cleanly inside math mode
  return match
    .replace(/\^(\{[^{}]+\}|[0-9]*[+-])/g, (_m, charge: string) => {
      const clean = charge.replace(/^\{|\}$/g, '');
      return `^{${clean}}`;
    })
    .replace(/_([0-9]+)/g, '_{$1}')
    .replace(/([A-Z][a-z]?)/g, '\\text{$1}');
}

function promoteBareMathInProse(prose: string): string {
  let out = prose;

  // Convert bare \ce{...} or \pu{...} chemical/unit macros outside $...$
  out = out.replace(
    /(?<!\$)(\\(?:ce|pu)\{(?:[^{}]|\{[^{}]*\})*\})/g,
    (_m, expr: string) => `$${normalizeLatexBody(expr)}$`
  );

  // Convert bare chemical formulas & ions outside math:
  // e.g. H_2O, CO_2, Ca(OH)_2, Al_2(SO_4)_3, SO_4^{2-}, NH_4^+, Fe^{3+}, Cl^-, O_2
  const chemChunk = '(?:[A-Z][a-z]?(?:_[0-9]+)?|\\((?:[A-Z][a-z]?(?:_[0-9]+)?)+\\)(?:_[0-9]+)?)';
  const ionCharge = '(?:\\^(?:\\{[0-9]*[+-]\\}|[0-9]*[+-]))';
  const chemFormulaRe = new RegExp(
    `(?<![A-Za-z0-9_\\\\.$])(${chemChunk}+${ionCharge}?)(?![A-Za-z0-9_/])`,
    'g'
  );

  out = out.replace(chemFormulaRe, (match) => {
    const hasParenSubscript = /\)[_][0-9]+/.test(match);
    const hasCharge = /\^/.test(match);
    const subscriptMatches = match.match(/_[0-9]+/g) || [];
    const hasTwoLetterElemWithSub = /[A-Z][a-z]_[0-9]+/.test(match);
    const elemCount = (match.match(/[A-Z][a-z]?/g) || []).length;

    const isChemical =
      hasCharge ||
      hasParenSubscript ||
      hasTwoLetterElemWithSub ||
      DIATOMIC_MOLECULES.has(match) ||
      (subscriptMatches.length >= 1 && elemCount >= 2);

    if (!isChemical) return match;
    return `$${formatChemicalTokenToLatex(match)}$`;
  });

  // Protect newly created inline $...$ chemical formulas before running general physics/power rules
  const chemPlaceholders: string[] = [];
  out = out.replace(/\$[^$\n]+\$/g, (m) => {
    const idx = chemPlaceholders.length;
    chemPlaceholders.push(m);
    return `\uE002BKCHEM${idx}\uE003`;
  });

  // Convert bare braced variables/powers outside math: V_{ef}, V_{rms}, 10^{-3}, x^{2}
  out = out.replace(
    /(?<![A-Za-z0-9_^\\.$])([A-Za-z0-9]+)_\{([^{}\n]+)\}(?![A-Za-z0-9_^{])/g,
    (_m, base: string, sub: string) => `$${base}_${formatLatexSubscript(sub)}$`
  );
  out = out.replace(
    /(?<![A-Za-z0-9_^\\.$])([A-Za-z0-9)\]]+)\^\{([^{}\n]+)\}(?![A-Za-z0-9_^{])/g,
    (_m, base: string, sup: string) => {
      const safeBase = UNIT_BASES.has(base.toLowerCase()) ? `\\text{${base}}` : base;
      return `$${safeBase}^{${sup}}$`;
    }
  );

  // Convert bare single-letter physics/math subscripts outside math: V_ef, V_rms, V_m, I_ef, x_1, K_sp
  out = out.replace(
    /(?<![A-Za-z0-9_\\.$])([A-Za-z])_([A-Za-z0-9]{1,6})(?![A-Za-z0-9_/])/g,
    (_m, base: string, sub: string) => `$${base}_${formatLatexSubscript(sub)}$`
  );

  // Convert bare powers outside math: x^2, y^2, 10^-3, 2^10, cm^2, s^-1
  out = out.replace(
    /(?<![A-Za-z0-9_^\\.$])([A-Za-z0-9]+)\^(-?[A-Za-z0-9]{1,4})(?![A-Za-z0-9_^/])/g,
    (_m, base: string, sup: string) => {
      const safeBase = UNIT_BASES.has(base.toLowerCase()) ? `\\text{${base}}` : base;
      return `$${safeBase}^${formatLatexSuperscript(sup)}$`;
    }
  );

  // Convert bare \frac{...}{...} and \sqrt{...} when written outside $...$
  out = out.replace(
    /(?<!\$)(\\(?:frac|dfrac|tfrac)\{[^{}\n]+\}\{[^{}\n]+\}|\\sqrt(?:\[[^\]\n]+\])?\{[^{}\n]+\})/g,
    (_m, expr: string) => `$${normalizeLatexBody(expr)}$`
  );

  // Convert simple Unicode square roots like √2 or √(a+b) into KaTeX radicals
  out = out.replace(
    /√\(([^()\n]+)\)|√([0-9]+(?:\.[0-9]+)?|[A-Za-z])(?![A-Za-z0-9_])/g,
    (_m, grouped: string | undefined, simple: string | undefined) =>
      `$\\sqrt{${normalizeLatexBody((grouped ?? simple ?? '').trim())}}$`
  );

  // Restore protected chemical inline math tokens
  return out.replace(/\uE002BKCHEM(\d+)\uE003/g, (_m, idxStr: string) => {
    const idx = Number(idxStr);
    return chemPlaceholders[idx] ?? '';
  });
}

function processNonCodeSegment(segment: string): string {
  // Step 1: Temporarily mask URLs / link targets so underscores/carets in URLs stay intact
  const urlPlaceholders: string[] = [];
  const withMaskedUrls = segment.replace(URL_OR_LINK_TARGET_RE, (match) => {
    const idx = urlPlaceholders.length;
    urlPlaceholders.push(match);
    return `\uE000BKURL${idx}\uE001`;
  });

  // Step 2: Normalize LaTeX delimiters (\[...\], \(...\)) and CommonMark **...** edge cases across inline math boundaries
  let normalized = withMaskedUrls
    .replace(/\\\[([\s\S]*?)\\\]/g, (_m, body: string) => `\n\n$$\n${body.trim()}\n$$\n\n`)
    .replace(/\\\(([\s\S]*?)\\\)/g, (_m, body: string) => `$${body.trim()}$`);

  normalized = normalizeMarkdownStructure(normalized);

  // Step 3: Split into existing math blocks ($$...$$ or $...$) vs prose, and normalize each
  const mathTokenRe = /(\$\$[\s\S]*?\$\$|\$(?!\s*[\d.,]+(?:\s|$))[^\n$]+?\$)/g;
  const parts = normalized.split(mathTokenRe);

  normalized = parts
    .map((part, idx) => {
      if (idx % 2 === 1) {
        if (part.startsWith('$$') && part.endsWith('$$')) {
          const inner = normalizeLatexBody(part.slice(2, -2).trim());
          return `\n\n$$\n${inner}\n$$\n\n`;
        }
        const trimmed = part.slice(1, -1).trim();
        if (!trimmed) return part;
        return `$${normalizeLatexBody(trimmed)}$`;
      }

      // Wrap standalone \begin{aligned}...\end{aligned} environments outside $$...$$
      const withStandaloneEnv = part.replace(
        STANDALONE_MATH_ENV_RE,
        (fullMatch) => `\n\n$$\n${normalizeLatexBody(fullMatch.trim())}\n$$\n\n`
      );

      const subParts = withStandaloneEnv.split(/(\$\$[\s\S]*?\$\$)/g);
      return subParts
        .map((sub, subIdx) => (subIdx % 2 === 1 ? sub : promoteBareMathInProse(sub)))
        .join('');
    })
    .join('');

  // Step 4: Restore URLs
  return normalized.replace(/\uE000BKURL(\d+)\uE001/g, (_m, idxStr: string) => {
    const idx = Number(idxStr);
    return urlPlaceholders[idx] ?? '';
  });
}

export function normalizeMathMarkdown(markdown: string): string {
  if (!markdown) return '';
  const segments = markdown.split(PROTECTED_SEGMENT_RE);
  return segments
    .map((segment, index) => (index % 2 === 1 ? segment : processNonCodeSegment(segment)))
    .join('');
}
