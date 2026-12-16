import { readFile, writeFile } from 'node:fs/promises';
import type { AstroIntegration } from 'astro';
import { generateLlmsFullTxtContent, generateLlmsTxtContent, generateMarkdownFile, processHtml, type PageData } from 'astro-llms-md';

// astro-llms-md only runs after a build. Convert live HTML with the same helpers in dev.
export function llmsDev(ids: string[], overviewIds: Set<string>, options: {
  name: string;
  description: string;
  excludeSelectors: string[];
}): AstroIntegration {
  let base = '';
  const routes = new Map(ids.map(id => [`/${id || 'index'}.md`, '/' + id]));
  const outlines = new Set(ids.filter(id => id.startsWith('api/') && !overviewIds.has(id)));
  function linkOutlines(index: string) {
    return index.replace(/\]\(([^)]+\/(api\/[\w/-]+))\.md\)/g, (link, url, id) =>
      outlines.has(id) ? `${link} ([outline](${url}.outline.md))` : link);
  }
  return {
    name: 'modus-llms-dev',
    hooks: {
      'astro:config:done'({ config }) { base = config.base.replace(/\/$/, ''); },
      async 'astro:build:done'({ dir }) {
        const index = new URL('llms.txt', dir);
        await writeFile(index, linkOutlines(await readFile(index, 'utf8')));
      },
      'astro:server:setup'({ server }) {
        server.middlewares.use(async (req, res, next) => {
          const url = req.url?.split('?')[0] ?? '';
          const path = url.startsWith(base + '/') ? url.slice(base.length) : url;
          const route = routes.get(path);
          if (!route && path !== '/llms.txt' && path !== '/llms-full.txt') return next();

          const origin = `http://localhost:${req.socket.localPort}${base}`;
          async function readPage(urlPath: string): Promise<PageData> {
            const response = await fetch(origin + (urlPath === '/' ? '/' : urlPath + '/'));
            if (!response.ok) throw new Error(`Failed to render ${urlPath} (${response.status})`);
            const page = await processHtml(await response.text(), { exclude_selectors: options.excludeSelectors });
            return { ...page, urlPath, filePath: null, source: 'ssr' };
          }

          try {
            if (route) {
              const markdown = generateMarkdownFile(await readPage(route), origin, 'always');
              res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
              return res.end(markdown);
            }
            const pages = await Promise.all([...routes.values()].map(readPage));
            res.setHeader('Content-Type', 'text/plain; charset=utf-8');
            res.end(path === '/llms.txt'
              ? linkOutlines(generateLlmsTxtContent(pages, origin, options.name, options.description, true))
              : generateLlmsFullTxtContent(pages, origin, options.name, 'always'));
          } catch (error) {
            next(error);
          }
        });
      },
    },
  };
}
