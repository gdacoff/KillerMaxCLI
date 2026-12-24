import TurndownService from 'turndown';
export function htmlToMarkdown(html, { url, maxLength = 50000 } = {}) {
  const converter = new TurndownService({ headingStyle: 'atx', codeBlockStyle: 'fenced' });
  converter.remove(['script','style','noscript','iframe','svg','template']);
  if (url) converter.addRule('links', {
    filter: 'a',
    replacement(text, node) {
      const href = node.getAttribute('href');
      if (!href) return text;
      try {
        const link = new URL(href, url);
        if (/^https?:$/.test(link.protocol)) return '[' + text + '](' + link.href + ')';
      } catch {}
      return text;
    }
  });
  return converter.turndown(String(html ?? '')).trim().slice(0, maxLength);
}
