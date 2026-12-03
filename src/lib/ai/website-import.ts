import { isDeliverableUrl } from '@/lib/webhooks/ssrf';
import { AiError } from './types';

const MAX_IMPORT_BYTES = 500_000;
const MAX_REDIRECTS = 3;

export interface ImportedWebsite {
  title: string;
  content: string;
  finalUrl: string;
}

export async function importWebsiteKnowledge(
  rawUrl: string
): Promise<ImportedWebsite> {
  const firstUrl = normalizeUrl(rawUrl);
  const { text, finalUrl } = await fetchText(firstUrl);
  const title = extractTitle(text) ?? new URL(finalUrl).hostname;
  const content = htmlToText(text);
  if (content.length < 40) {
    throw new AiError(
      'The page did not contain enough readable text to import.',
      {
        code: 'empty_website',
        status: 400,
      }
    );
  }
  return { title, content, finalUrl };
}

function normalizeUrl(rawUrl: string): URL {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new AiError('Enter a valid website URL.', {
      code: 'invalid_url',
      status: 400,
    });
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new AiError('Website URL must start with http:// or https://.', {
      code: 'invalid_url',
      status: 400,
    });
  }
  return url;
}

async function fetchText(
  startUrl: URL
): Promise<{ text: string; finalUrl: string }> {
  let current = startUrl;
  for (let redirects = 0; redirects <= MAX_REDIRECTS; redirects += 1) {
    if (!(await isDeliverableUrl(current.toString()))) {
      throw new AiError('That website URL is not publicly reachable.', {
        code: 'blocked_url',
        status: 400,
      });
    }

    const res = await fetch(current, {
      headers: {
        Accept: 'text/html,text/plain,application/xhtml+xml',
        'User-Agent': 'wacrm-knowledge-import/1.0',
      },
      redirect: 'manual',
      signal: AbortSignal.timeout(15_000),
    }).catch((err) => {
      throw new AiError(
        `Could not fetch the website: ${err instanceof Error ? err.message : String(err)}`,
        { code: 'website_fetch_failed', status: 502 }
      );
    });

    if ([301, 302, 303, 307, 308].includes(res.status)) {
      const location = res.headers.get('location');
      if (!location) break;
      current = normalizeUrl(new URL(location, current).toString());
      continue;
    }

    if (!res.ok) {
      throw new AiError(`Website returned HTTP ${res.status}.`, {
        code: 'website_fetch_failed',
        status: 400,
      });
    }

    const contentType = res.headers.get('content-type') ?? '';
    if (
      contentType &&
      !contentType.includes('text/html') &&
      !contentType.includes('text/plain') &&
      !contentType.includes('application/xhtml+xml')
    ) {
      throw new AiError(
        'Only HTML or plain-text pages can be imported from URL.',
        {
          code: 'unsupported_content_type',
          status: 400,
        }
      );
    }

    const text = (await res.text()).slice(0, MAX_IMPORT_BYTES);
    return { text, finalUrl: current.toString() };
  }

  throw new AiError('The website redirected too many times.', {
    code: 'too_many_redirects',
    status: 400,
  });
}

function extractTitle(html: string): string | null {
  const match = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (!match) return null;
  const title = decodeEntities(stripTags(match[1])).trim();
  return title || null;
}

function htmlToText(html: string): string {
  return decodeEntities(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
      .replace(/<template[\s\S]*?<\/template>/gi, ' ')
      .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
      .replace(
        /<\/(p|div|section|article|main|header|footer|li|h[1-6]|tr)>/gi,
        '\n'
      )
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<[^>]+>/g, ' ')
      .replace(/[ \t\r\f\v]+/g, ' ')
      .replace(/\n\s+/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
  ).trim();
}

function stripTags(value: string): string {
  return value.replace(/<[^>]+>/g, ' ');
}

function decodeEntities(value: string): string {
  return value
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_m, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_m, code) =>
      String.fromCodePoint(Number.parseInt(code, 16))
    );
}
