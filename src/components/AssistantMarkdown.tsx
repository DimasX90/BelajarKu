import React, { useMemo } from 'react';
import ReactMarkdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import 'katex/dist/katex.min.css';
import { normalizeMathMarkdown } from '../utils/assistantMarkdown';

interface AssistantMarkdownProps {
  content: string;
}

const MARKDOWN_COMPONENTS: Components = {
  h1: ({ children }) => (
    <h1 className="text-base font-bold text-[#1F2329] dark:text-[#F3F4F6] mt-3 mb-1.5 first:mt-0 break-words">
      {children}
    </h1>
  ),
  h2: ({ children }) => (
    <h2 className="text-[15px] font-bold text-[#1F2329] dark:text-[#F3F4F6] mt-3 mb-1.5 first:mt-0 break-words">
      {children}
    </h2>
  ),
  h3: ({ children }) => (
    <h3 className="text-sm font-bold text-[#1F2329] dark:text-[#F3F4F6] mt-2.5 mb-1 first:mt-0 break-words">
      {children}
    </h3>
  ),
  h4: ({ children }) => (
    <h4 className="text-sm font-semibold text-[#1F2329] dark:text-[#F3F4F6] mt-2 mb-1 first:mt-0 break-words">
      {children}
    </h4>
  ),
  p: ({ children }) => (
    <p className="mb-2 last:mb-0 leading-relaxed break-words max-w-full">
      {children}
    </p>
  ),
  ul: ({ children }) => (
    <ul className="list-disc pl-5 mb-2 last:mb-0 space-y-1 max-w-full">
      {children}
    </ul>
  ),
  ol: ({ children }) => (
    <ol className="list-decimal pl-5 mb-2 last:mb-0 space-y-1 max-w-full">
      {children}
    </ol>
  ),
  li: ({ children }) => (
    <li className="leading-relaxed break-words [&>p]:mb-1 [&>p:last-child]:mb-0">
      {children}
    </li>
  ),
  strong: ({ children }) => (
    <strong className="font-semibold text-[#111827] dark:text-white">
      {children}
    </strong>
  ),
  em: ({ children }) => (
    <em className="italic text-[#1F2329] dark:text-[#F3F4F6]">{children}</em>
  ),
  hr: () => (
    <hr className="my-3 border-t border-[#E5E7EB] dark:border-[#34363C]" />
  ),
  blockquote: ({ children }) => (
    <blockquote className="my-2 border-l-2 border-[#DE4C3A] pl-3 text-[#4B5563] dark:text-[#D1D5DB] italic break-words">
      {children}
    </blockquote>
  ),
  pre: ({ children }) => (
    <pre className="my-2 max-w-full overflow-x-auto rounded-xl bg-[#1F2329] dark:bg-[#141517] text-[#F3F4F6] p-3 text-xs font-mono leading-relaxed">
      {children}
    </pre>
  ),
  code: ({ className, children, ...props }) => {
    const isBlock = Boolean(className && className.includes('language-'));
    if (isBlock) {
      return (
        <code className={`${className || ''} font-mono text-xs`} {...props}>
          {children}
        </code>
      );
    }
    return (
      <code
        className="rounded-md bg-black/5 dark:bg-white/10 px-1.5 py-0.5 font-mono text-[12px] text-[#DE4C3A] dark:text-[#FCA5A5] break-all"
        {...props}
      >
        {children}
      </code>
    );
  },
  table: ({ children }) => (
    <div className="my-2 max-w-full overflow-x-auto rounded-xl border border-[#E5E7EB] dark:border-[#34363C]">
      <table className="w-full border-collapse text-xs text-left">
        {children}
      </table>
    </div>
  ),
  th: ({ children }) => (
    <th className="border-b border-[#E5E7EB] dark:border-[#34363C] bg-black/[0.03] dark:bg-white/[0.04] px-2.5 py-1.5 font-semibold">
      {children}
    </th>
  ),
  td: ({ children }) => (
    <td className="border-b border-[#E5E7EB]/70 dark:border-[#34363C]/70 px-2.5 py-1.5 align-top">
      {children}
    </td>
  ),
  a: ({ href, children }) => {
    const safeHref =
      href && /^(https?:\/\/|mailto:)/i.test(href) ? href : undefined;
    return (
      <a
        href={safeHref}
        target="_blank"
        rel="noopener noreferrer"
        className="text-[#DE4C3A] underline underline-offset-2 hover:opacity-80 break-all"
      >
        {children}
      </a>
    );
  },
};

export const AssistantMarkdown: React.FC<AssistantMarkdownProps> = ({ content }) => {
  const normalized = useMemo(() => normalizeMathMarkdown(content), [content]);

  return (
    <div className="assistant-markdown text-sm text-[#1F2329] dark:text-[#F3F4F6] min-w-0 max-w-full">
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[[rehypeKatex, { throwOnError: false, strict: false }]]}
        components={MARKDOWN_COMPONENTS}
      >
        {normalized}
      </ReactMarkdown>
    </div>
  );
};
