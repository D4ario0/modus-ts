import { getCollection } from 'astro:content';
import type { APIRoute } from 'astro';

// Result is hand-written. Read its operation tables rather than maintaining a second list.
function resultOutline(body: string) {
  const sections = body.split(/^## /m);
  const statement = sections.shift()?.match(/```ts[^]*?```/)?.[0];
  const groups = sections.map(section => {
    const names = new Set([...section.matchAll(/^\| `([\w.]+)\(/gm)].map(match => match[1]));
    return '- ' + section.split('\n')[0] + (names.size ? ': ' + [...names].join(', ') : '');
  });
  return `${statement}\n\n${groups.join('\n')}`;
}

export async function getStaticPaths() {
  return (await getCollection('docs')).flatMap(({ id, data, body }) => {
    const outline = id === 'api/result' ? resultOutline(body!) : data.outline;
    if (!outline) return [];
    const full = id.split('/').pop() + '.md';
    const text = `# ${data.title}\n\n${data.description}\n\n${outline}\n\n[Full reference](./${full})\n`;
    return [{ params: { id }, props: { text } }];
  });
}

export const GET: APIRoute = ({ props }) => new Response(props.text, {
  headers: { 'Content-Type': 'text/markdown; charset=utf-8' },
});
