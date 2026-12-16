// @ts-check
import { join } from 'node:path';
import { defineConfig } from 'astro/config';
import starlight from '@astrojs/starlight';
import { llmsDev } from './src/lib/llms-dev.ts';
import llms from 'astro-llms-md';
import { coreSectionFor, coreSections, groupForId, moduleGroups } from './src/lib/module-groups.ts';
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
// Reference is grouped by package. Each companion package lists its overview first;
// modus.ts is split into sections because it has ~30 modules.
const overviewIds = new Set(packageOverviews().map(({ id }) => id));
const apiGroups = moduleGroups.map(({ id, label }) => {
  const entries = modules.filter(({ id: entryId, title }) => groupForId(entryId, title).id === id);
  /** @param {{ id: string, title: string }} entry */
  const link = ({ id: slug, title }) => ({ label: overviewIds.has(slug) ? 'Overview' : title, slug });
  const items = id !== 'core'
    ? [...entries.filter(e => overviewIds.has(e.id)), ...entries.filter(e => !overviewIds.has(e.id))].map(link)
    : [...coreSections.map(({ label }) => label), 'More'].map(section => ({
        label: section,
        items: entries.filter(({ title }) => coreSectionFor(title) === section).map(link),
      })).filter(section => section.items.length > 0);
  return { label, collapsed: id !== 'core', items };
}).filter(group => group.items.length > 0);

// Reading path: why, first steps, the one convention every module follows, then recipes by task.
const guideSections = [
  { label: 'Start here', items: ['guides/start', 'guides/philosophy'] },
  { label: 'Errors as values', items: ['guides/errors-as-values', 'guides/results', 'guides/narrowing', 'guides/effect'] },
  { label: 'Recipes', items: ['guides/csv', 'guides/xml', 'guides/streams', 'guides/http', 'guides/persistence', 'guides/dates', 'guides/crypto', 'guides/schedules', 'guides/services'] },
];
const guides = guideSections.flatMap(section => section.items);
const llmsOptions = {
  name: 'Modus',
  description: 'Modus is the progressive standard library for TypeScript: Result-based modules for data formats, numbers, dates, streams, HTTP and crypto that work together.',
  excludeSelectors: ['.sl-anchor-link', 'footer', 'button'],
};

export default defineConfig({
  site: process.env.SITE_URL || 'https://d4ario0.github.io',
  base,
  session: false,
  redirects: {
    '/reference': `${base}/docs/references/`,
    '/docs/guides': `${base}/guides/philosophy/`,
    '/guides/mental-model': `${base}/guides/errors-as-values/`,
    '/guides/result-basics': `${base}/guides/errors-as-values/`,
  },
  vite: { plugins: [tailwindcss()] },
  integrations: [
    llms(llmsOptions),
    baseLinks(base),
    llmsDev(['', 'docs/references', ...guides, ...modules.map(m => m.id)], overviewIds, llmsOptions),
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
        ...guideSections,
        {
          label: 'Reference',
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
