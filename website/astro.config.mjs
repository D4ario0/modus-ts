// @ts-check
import { join } from 'node:path';
import { defineConfig } from 'astro/config';
import starlight from '@astrojs/starlight';
import { llmsDev } from './src/lib/llms-dev.ts';
import llms from 'astro-llms-md';
import { groupForId, moduleGroups } from './src/lib/module-groups.ts';
import { library, packageModules, packageOverviews, companionPackages, publicModules } from './src/lib/public-modules.ts';
import tailwindcss from '@tailwindcss/vite';
import { baseLinks } from './src/lib/base-links.ts';

// Served from GitHub Pages at https://d4ario0.github.io/modus-ts/.
const base = '/modus-ts';

// TypeDoc pages are virtual. Link by collection ID so navigation never depends on disk paths.
const publicIndex = join(library, 'src/index.ts');
const modules = [
  ...publicModules().values(),
  // Result re-exports external declarations, so its reference is written in Markdown.
  { id: 'api/result', title: 'Result' },
  ...packageOverviews().map(({ id, title }) => ({ id, title })),
  ...companionPackages.flatMap(pkg => [...packageModules(pkg).values()]),
].sort((a, b) => a.title.localeCompare(b.title));
const apiGroups = moduleGroups.map(({ id, label }) => ({
  label,
  items: modules
    .filter(({ id: entryId, title }) => groupForId(entryId, title).id === id)
    .map(({ id: slug, title }) => ({ label: title, slug })),
})).filter(group => group.items.length > 0);

const guides = ['docs/guides', 'guides/start', 'guides/mental-model', 'guides/result-basics', 'guides/results', 'guides/narrowing', 'guides/effect', 'guides/csv', 'guides/xml', 'guides/streams', 'guides/http', 'guides/crypto', 'guides/dates'];
const llmsOptions = {
  name: 'Modus',
  description: 'Modus is a TypeScript standard library for data conversion, arithmetic, dates, streams, and HTTP.',
  excludeSelectors: ['.sl-anchor-link', 'footer', 'button'],
};

export default defineConfig({
  site: process.env.SITE_URL || 'https://d4ario0.github.io',
  base,
  session: false,
  redirects: { '/reference': `${base}/docs/references/` },
  vite: { plugins: [tailwindcss()] },
  integrations: [
    llms(llmsOptions),
    baseLinks(base),
    llmsDev(['', 'docs/references', ...guides, ...modules.map(m => m.id)], llmsOptions),
    // The sidebar and TypeDoc loader both read exports outside Vite's project root.
    {
      name: 'modus-public-exports',
      hooks: {
        'astro:config:setup': ({ addWatchFile }) => addWatchFile(publicIndex),
        'astro:server:setup': ({ server }) => { server.watcher.add(publicIndex); },
      },
    },
    starlight({
      title: 'Modus',
      head: [{ tag: 'script', content: `if(location.pathname.startsWith('${base}/api/'))document.documentElement.dataset.api=''` }],
      components: { PageTitle: './src/components/PageTitle.astro', Header: './src/components/Header.astro', Hero: './src/components/Hero.astro' },
      customCss: [
        './src/styles/tailwind.css',
        '@fontsource/ibm-plex-sans/400.css',
        '@fontsource/ibm-plex-sans/400-italic.css',
        '@fontsource/ibm-plex-sans/500.css',
        '@fontsource/ibm-plex-sans/600.css',
        '@fontsource/ibm-plex-sans/700.css',
        '@fontsource-variable/jetbrains-mono',
        './src/styles/docs.css',
      ],
      sidebar: [
        { label: 'Guides', items: guides },
        {
          label: 'References',
          items: [
            { label: 'API reference', slug: 'docs/references' },
            ...apiGroups,
          ],
        },
      ],
    }),
  ],
  output: 'static',
});
