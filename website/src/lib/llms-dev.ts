import type { AstroIntegration } from 'astro';
import { generateLlmsFullTxtContent, generateLlmsTxtContent, generateMarkdownFile, processHtml, type PageData } from 'astro-llms-md';

// astro-llms-md only runs after a build. Convert live HTML with the same helpers in dev.
export function llmsDev(ids: string[], options: {
  name: string;
  description: string;
  excludeSelectors: string[];
}): AstroIntegration {
  const routes = new Map(ids.map(id => [`/${id || 'index'}.md`, '/' + id]));
  return {
    name: 'modus-llms-dev',
    hooks: {
      'astro:server:setup'({ server }) {
        server.middlewares.use(async (req, res, next) => {
          const path = req.url?.split('?')[0] ?? '';
          const route = routes.get(path);
          if (!route && path !== '/llms.txt' && path !== '/llms-full.txt') return next();

          const origin = `http://localhost:${req.socket.localPort}`;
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
              ? generateLlmsTxtContent(pages, origin, options.name, options.description, true)
              : generateLlmsFullTxtContent(pages, origin, options.name, 'always'));
          } catch (error) {
            next(error);
          }
        });
      },
    },
  };
}
