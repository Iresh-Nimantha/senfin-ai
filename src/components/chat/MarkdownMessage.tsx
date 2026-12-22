import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { sanitizeExternalUrl } from '@/src/lib/security/sanitize';

interface MarkdownMessageProps {
  content: string;
}

/**
 * Renders assistant Markdown safely using react-markdown with GFM tables and
 * strict URL protocol filtering (blocks javascript: and data: URIs).
 */
export function MarkdownMessage({ content }: MarkdownMessageProps) {
  return (
    <div className="senfin-markdown text-[15px] text-foreground">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          a({ href, children }) {
            const safeHref = sanitizeExternalUrl(href);
            if (!safeHref) {
              return <span>{children}</span>;
            }
            return (
              <a href={safeHref} target="_blank" rel="noopener noreferrer">
                {children}
              </a>
            );
          },
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
