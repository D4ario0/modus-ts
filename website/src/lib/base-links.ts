import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { AstroIntegration } from 'astro';

/**
 * Prefixes root-absolute `href`/`src` attributes in the built HTML with the site base path.
 * Content links are written as `/guides/...`; this keeps them working when the site is served from a sub-path.
 * Also adds the base to absolute site URLs in the generated `llms*.txt` and Markdown pages.
 */
export function baseLinks(base: string): AstroIntegration {
  const prefix = base.replace(/\/$/, '');
  const escaped = prefix.slice(1).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(`\\b(href|src)=(["'])/(?!/|${escaped}(?:[/"'#?]))`, 'g');
  let siteUrl = new RegExp('$^');
  return {
    name: 'modus-base-links',
    hooks: {
      'astro:config:done': ({ config }) => {
        if (!config.site) return;
        const origin = config.site.replace(/\/$/, '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        siteUrl = new RegExp(`${origin}/(?!${escaped}(?:[/)\\s"'#?]|$))`, 'gm');
      },
      'astro:build:done': async ({ dir }) => {
        if (!prefix) return;
        const root = fileURLToPath(dir);
        for (const file of await readdir(root, { recursive: true })) {
          const isHtml = file.endsWith('.html');
          if (!isHtml && !file.endsWith('.md') && !file.endsWith('.txt')) continue;
          const path = join(root, file);
          const text = await readFile(path, 'utf8');
          const out = isHtml
            ? text.replace(pattern, `$1=$2${prefix}/`)
            : text.replace(siteUrl, match => `${match}${prefix.slice(1)}/`);
          if (out !== text) await writeFile(path, out);
        }
      },
    },
  };
}
