# Modus documentation

Run these commands from `website/` after installing the workspace dependencies with pnpm.

- `pnpm astro dev --background` starts the local site.
- `pnpm astro dev status` shows the URL. Use `pnpm astro dev stop` to stop it.
- `pnpm build` builds the static pages and Pagefind search index for Cloudflare.

Edit the guides under `src/content/docs/guides/`. The homepage is in `src/components/Hero.astro`.

The Astro collection in `src/content.config.ts` combines Starlight guides with the TypeDoc loader in `src/lib/typedoc.ts`. The loader reads the sibling library’s public exports and the optional YAML entry point, then renders API pages in memory. Restart the server after editing library JSDoc. No generated Markdown needs to be committed.

Tailwind utilities are available through `src/styles/tailwind.css`. Keep this stylesheet first in Starlight’s `customCss` list so the compatibility layer loads before the site styles.

The Cloudflare adapter uses Node for prerendering. Set `SITE_URL` to the public origin before deploying so the sitemap and LLM index link to the deployed site. Local builds default to `http://localhost:4321`.

## Documentation for LLMs

In development, open `/llms.txt` on the running Astro server. The dev integration converts live HTML to Markdown on request. During `pnpm build`, [astro-llms-md](https://github.com/tfmurad/astro-llms-md) converts each rendered page to Markdown. Use `/llms.txt` to find individual pages or `/llms-full.txt` for the entire documentation. The homepage is available at `/index.md`. For other pages, replace the trailing slash with `.md`, for example `/guides/start.md` or `/api/num.md`.

The workspace pins the plugin and applies a pnpm patch to include prerendered `/api/` pages, preserve Expressive Code line breaks and language labels, and keep multiline titles on one index line. Check these behaviors when upgrading.
