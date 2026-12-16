import type { Loader } from 'astro/loaders';
import { join } from 'node:path';
import { packageModules, packageOverviews, companionPackages, publicModules, library } from './public-modules';
import {
  Application, Comment, ContainerReflection, ReferenceReflection, ReflectionKind, type DeclarationReflection, type SignatureReflection,
} from 'typedoc';

const code = (text: string) => '```ts\n' + text + '\n```';
const prose = (parts: Comment['summary'] = []) =>
  Comment.combineDisplayParts(parts).replace(/\{@link ([^}]+)\}/g, '`$1`').trim();

const tagText = (comment: Comment | undefined, name: string) =>
  (comment?.blockTags ?? []).filter(t => t.tag === name).map(t => prose(t.content)).filter(Boolean);

// Reads top to bottom: what it does, how to call it, what goes in, what comes out, an example.
function documentation(comment?: Comment, { summary = true } = {}) {
  const parts = [summary ? prose(comment?.summary) : ''];
  for (const text of tagText(comment, '@deprecated')) parts.push('> **Deprecated.** ' + text);
  for (const text of tagText(comment, '@returns')) parts.push('**Returns** ' + text);
  for (const text of tagText(comment, '@throws')) parts.push('**Throws** ' + text);
  const examples = tagText(comment, '@example');
  if (examples.length) parts.push('**Example**', ...examples);
  for (const text of tagText(comment, '@see')) parts.push('**See also** ' + text);
  return parts.filter(Boolean).join('\n\n');
}

// TypeScript may suffix imported aliases to disambiguate declarations internally.
const typeName = (type: unknown) => String(type).replace(/\bResult\$\d+\b/g, 'Result');

function signature(name: string, fn: SignatureReflection) {
  const generics = fn.typeParameters?.map(p => p.name +
    (p.type ? ' extends ' + typeName(p.type) : '') +
    (p.default ? ' = ' + typeName(p.default) : ''));
  const args = fn.parameters?.map(p =>
    (p.flags.isRest ? '...' : '') + p.name + (p.flags.isOptional || p.defaultValue ? '?' : '') +
    ': ' + typeName(p.type));
  return name + (generics?.length ? '<' + generics.join(', ') + '>' : '') +
    '(' + (args ?? []).join(', ') + '): ' + typeName(fn.type);
}

const resolve = (item: DeclarationReflection) =>
  item instanceof ReferenceReflection ? item.getTargetReflectionDeep() as DeclarationReflection : item;

// Headings are slugged the same way Starlight does it, so alias anchors land on the right section.
const slug = (name: string) => name.toLowerCase().replace(/[^\w-]+/g, '');

function memberDocs(item: DeclarationReflection, aliases: string[] = []) {
  const target = resolve(item);
  const parts = ['### ' + item.name, prose(target.comment?.summary)];
  if (aliases.length) parts.push('**Also exported as** ' +
    aliases.map(name => `<span id="${slug(name)}"></span>\`${name}\``).join(', '));
  const signatures = target.signatures ??
    (target.type?.type === 'reflection' ? target.type.declaration.signatures : undefined);
  if (!signatures?.length && target.type) {
    const alias = target.kindOf(ReflectionKind.TypeAlias);
    parts.push(code((alias ? 'type ' : 'const ') + item.name + (alias ? ' = ' : ': ') + typeName(target.type)));
  }
  parts.push(documentation(target.comment, { summary: false }));
  // Overloads share one block, like a .d.ts: the reader compares the forms side by side.
  if (signatures?.length) {
    const first = <T,>(pick: (fn: SignatureReflection) => T | undefined) =>
      signatures.map(pick).find(value => value !== undefined && value !== '');
    const documented = signatures.find(fn => fn.comment?.blockTags.length) ?? signatures[0]!;
    const widest = [...signatures].sort((a, b) => (b.parameters?.length ?? 0) - (a.parameters?.length ?? 0))[0]!;
    const params = (widest.parameters ?? []).flatMap(p => {
      const description = prose(p.comment?.summary);
      return description ? ['- `' + p.name + '` ' + description] : [];
    });
    parts.push(first(fn => prose(fn.comment?.summary)) ?? '',
      code(signatures.map(fn => signature(item.name, fn)).join('\n')),
      params.length ? '**Parameters**\n\n' + params.join('\n') : '',
      documentation(documented.comment, { summary: false }));
  }
  const props = (target.children ?? [])
    .filter(prop => !prop.flags.isPrivate && !prop.inheritedFrom && prop.kindOf(ReflectionKind.Property))
    .map(prop => '- `' + prop.name + (prop.flags.isOptional ? '?' : '') + ': ' + typeName(prop.type) + '` ' +
      prose(prop.comment?.summary));
  if (props.length) parts.push('**Properties**\n\n' + props.join('\n'));
  return parts.filter(Boolean).join('\n\n');
}

/** One-letter marker shown in the page outline: function, class, type, namespace or value. */
function kindOf(item: DeclarationReflection) {
  const target = resolve(item);
  if (target.kindOf(ReflectionKind.Class)) return 'C';
  if (target.kindOf(ReflectionKind.SomeType)) return 'T';
  if (target.kindOf(ReflectionKind.Namespace)) return 'N';
  if (target.signatures?.length || target.type?.type === 'reflection' && target.type.declaration.signatures?.length)
    return 'f';
  return 'V';
}
const kindTitle: Record<string, string> = { C: 'class', T: 'type', N: 'namespace', f: 'function', V: 'value' };

/** `export const toKebabCase = kebabCase` documents nothing new; fold it into `kebabCase`. */
function aliasOf(item: DeclarationReflection, names: Set<string>) {
  const target = resolve(item);
  const value = target.defaultValue?.trim();
  if (value && value !== item.name && names.has(value)) return value;
  const linked = Comment.combineDisplayParts(target.comment?.summary ?? [])
    .match(/^Alias for \{@link (\w+)\}/)?.[1];
  return linked && names.has(linked) ? linked : undefined;
}

// TypeDoc moves `@category` tags out of comments and onto the parent's `categories`.
function categoryOf(item: DeclarationReflection, tagged: Map<DeclarationReflection, string>) {
  const label = tagged.get(item);
  if (label && label !== 'Other') return label.charAt(0).toUpperCase() + label.slice(1);
  const target = resolve(item);
  if (target.kindOf(ReflectionKind.SomeType)) return 'Types';
  if (target.signatures?.length || target.type?.type === 'reflection' && target.type.declaration.signatures?.length)
    return 'Functions';
  return 'Values';
}

// Groups follow the order the source introduces them, entry file first; members inside a group stay alphabetical.
const position = (item: DeclarationReflection) => {
  const src = resolve(item).sources?.[0];
  return [src?.fullFileName ?? '', src?.line ?? 0] as const;
};

function groupedMembers(mod: ContainerReflection, entry?: string) {
  const children = mod.children ?? [];
  const tagged = new Map<DeclarationReflection, string>();
  for (const { title, children: items } of mod.categories ?? []) for (const item of items) tagged.set(item as DeclarationReflection, title);
  const names = new Set(children.map(c => c.name));
  const aliases = new Map<string, string[]>();
  const members: DeclarationReflection[] = [];
  for (const item of children) {
    const canonical = aliasOf(item, names);
    if (canonical) aliases.set(canonical, [...aliases.get(canonical) ?? [], item.name]);
    else members.push(item);
  }
  const bySource = [...members].sort((a, b) => {
    const [fa, la] = position(a), [fb, lb] = position(b);
    return Number(fb === entry) - Number(fa === entry) || fa.localeCompare(fb) || la - lb;
  });
  const groups = new Map<string, DeclarationReflection[]>();
  for (const item of bySource) {
    const label = categoryOf(item, tagged);
    groups.set(label, [...groups.get(label) ?? [], item]);
  }
  const kinds: [name: string, kind: string][] = [];
  const sections = [...groups].map(([label, items]) => [
    '## ' + label,
    ...items.sort((a, b) => a.name.localeCompare(b.name)).map(item => {
      kinds.push([item.name, kindOf(item)]);
      return memberDocs(item, aliases.get(item.name)?.sort());
    }),
  ].join('\n\n'));
  // A compact index of every group, so a reader can pick an operation before loading the full reference.
  const inventory = members.length <= 4 ? '' : [
    '| Group | Operations |', '|---|---|',
    ...[...groups].map(([label, items]) =>
      '| ' + label + ' | ' + items.map(i => `[${i.name}](#${slug(i.name)})`).sort((x, y) => x.localeCompare(y)).join(', ') + ' |'),
  ].join('\n');
  const outline = [...groups].map(([label, items]) => {
    const names = items.flatMap(({ name }) => [name, ...(aliases.get(name) ?? [])]);
    return `- ${label}: ${names.join(', ')}`;
  }).join('\n');
  return { sections, kinds, inventory, outline, exports: children.length };
}

async function convert(root: string, modules: ReturnType<typeof publicModules>) {
  const app = await Application.bootstrap({
    tsconfig: join(root, 'tsconfig.json'),
    entryPoints: [...modules.keys()],
    jsDocCompatibility: { exampleTag: false },
    excludeExternals: true,
    excludePrivate: true,
  });
  const project = await app.convert();
  if (!project) throw new Error('TypeDoc conversion failed: ' + root);
  // TypeDoc does not wrap a lone entry point in a module reflection.
  const mods = modules.size === 1 ? [project] : project.children ?? [];
  if (mods.length !== modules.size) throw new Error('Incomplete TypeDoc module list: ' + root);
  return mods.map(mod => {
    const path = 'sources' in mod ? mod.sources?.[0]?.fullFileName : [...modules.keys()][0];
    const entry = path && modules.get(path);
    if (!entry) throw new Error('Unknown TypeDoc module: ' + mod.name);
    const { title, summary, id, statement } = entry;
    const description = summary || title + ' API';
    const intro = documentation(mod.comment) || summary || `${title} API.`;
    const { sections, kinds, inventory, outline, exports } = groupedMembers(mod, path);
    // External declarations such as node:path have no TypeDoc reflections.
    const external = !exports && entry.externalExports?.length ? entry.externalExports : undefined;
    const meta = external ? undefined : `<p class="api-meta">${exports} export${exports === 1 ? '' : 's'} · ` +
      `${sections.length} group${sections.length === 1 ? '' : 's'}</p>`;
    const importBlock = intro.includes(statement) ? undefined : code(statement);
    const body = [importBlock, entry.narrative, intro, meta, inventory, ...sections].filter(Boolean).join('\n\n');
    return { id, title, description, body, kinds, outline: code(statement) + '\n\n' + (external ? '- Re-exports: ' + external.join(', ') : outline) };
  });
}

async function reference() {
  return [
    ...await convert(library, publicModules()),
    ...(await Promise.all(companionPackages.map(pkg => convert(pkg.root, packageModules(pkg))))).flat(),
  ];
}

type Rendered = Awaited<ReturnType<Parameters<Loader['load']>[0]['renderMarkdown']>>;

/**
 * Group headings get a `group-` id so a "Search" group never pushes the `search` function to `#search-1`.
 * Member ids are recounted among members only, keeping links like `/api/str/#search` stable.
 */
function reslug(rendered: Rendered, kinds: [string, string][] = []): Rendered {
  const seen = new Map<string, number>();
  const renames = (rendered.metadata?.headings ?? []).map(h => {
    let next = 'group-' + slug(h.text);
    if (h.depth !== 2) {
      const base = h.slug.replace(/-\d+$/, '');
      const n = seen.get(base) ?? 0;
      seen.set(base, n + 1);
      next = n ? `${base}-${n}` : base;
    }
    return [h, next] as const;
  });
  let html = rendered.html;
  renames.forEach(([h], i) => { html = html.replaceAll(`id="${h.slug}"`, `id="\0${i}"`).replaceAll(`href="#${h.slug}"`, `href="#\0${i}"`); });
  renames.forEach(([h, next], i) => { html = html.replaceAll(`"\0${i}"`, `"${next}"`).replaceAll(`"#\0${i}"`, `"#${next}"`); h.slug = next; });
  // Tag outline links with the member kind. The TOC is built from heading metadata, so a scoped style does it without JS.
  const byKind = new Map<string, string[]>();
  let k = 0;
  for (const h of rendered.metadata?.headings ?? []) {
    if (h.depth !== 3 || kinds[k]?.[0] !== h.text) continue;
    const kind = kinds[k++]![1];
    byKind.set(kind, [...byKind.get(kind) ?? [], `[href="#${h.slug}"]`]);
  }
  const style = [...byKind].map(([kind, links]) =>
    `:is(starlight-toc,mobile-starlight-toc) a:is(${links.join(',')})::before{content:"${kind}";` +
    `--kind:var(--kind-${kindTitle[kind]})}`).join('');
  if (style) html += `<style>${style}</style>`;
  return { ...rendered, html };
}

/** Keep Starlight's guide loader, schema and rendering pipeline for all docs. */
export function typedocLoader(guides: Loader): Loader {
  return {
    name: 'modus-docs',
    async load(context) {
      await guides.load(context);
      const pages = [
        ...packageOverviews().map(page => ({ ...page, outline: undefined, kinds: [] as [string, string][] })),
        ...await reference(),
      ];
      for (const { id, title, description, body, kinds, outline } of pages) {
        const filePath = `src/content/docs/${id}.md`;
        const data = await context.parseData({ id, data: { title, description, outline }, filePath });
        const rendered = reslug(await context.renderMarkdown(body), kinds);
        context.store.set({ id, filePath, data, body, rendered });
      }
    },
  };
}
