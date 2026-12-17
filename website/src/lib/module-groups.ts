import { companionPackages } from './public-modules.ts';

// One group per published package, in sidebar order. `modus.ts` first, platform packages last.
const icons: Record<string, string> = {
  core: 'M3 5h18M12 5v15M8 20h8',
  'data-structures': 'M12 3v6M5 15v-6h14v6M2 15h6v6H2zM16 15h6v6h-6zM9 1h6v4H9z',
  encoding: 'M8 5l-7 7 7 7M16 5l7 7-7 7M14 3l-4 18',
  http: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM2 12h20M12 2c3 3 4 6.5 4 10s-1 7-4 10c-3-3-4-6.5-4-10s1-7 4-10z',
  persistence: 'M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3zM4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3',
  log: 'M2 4h20v16H2zM6 9l3 3-3 3M12 15h5',
  math: 'M3 8h18M3 16h18M10 3L6 21M18 3l-4 18',
  crypto: 'M7 11V8a5 5 0 0 1 10 0v3M5 11h14v10H5z',
  pki: 'M4 4h16v12H4zM8 8h8M8 12h5M14 16l2 5 2-5',
  net: 'M5 12h14M12 5v14M3 3h18v18H3z',
  i18n: 'M4 5h8M8 3v2M6 5c0 4 3 7 6 8M10 5c0 4-3 7-6 8M13 21l4-9 4 9M14.5 18h5',
  node: 'M12 2l9 5v10l-9 5-9-5V7zM12 22V12M3 7l9 5 9-5',
  browser: 'M2 4h20v16H2zM2 9h20M6 6.5h.01M9 6.5h.01',
};

const order = ['core', 'data-structures', 'encoding', 'http', 'persistence', 'math', 'crypto', 'pki', 'net', 'i18n', 'node', 'browser'];

export interface ModuleGroup { id: string; label: string; icon: string }

export const moduleGroups: ModuleGroup[] = order.flatMap(id => {
  if (id === 'core') return [{ id, label: 'modus.ts', icon: icons.core! }];
  const pkg = companionPackages.find(p => p.id === id);
  return pkg ? [{ id, label: pkg.name, icon: icons[id]! }] : [];
});

/**
 * Sections inside `modus.ts`, which is too large for one flat list.
 * A core module missing here lands in "More" so new modules still show up.
 */
export const coreSections = [
  { label: 'Results and validation', members: ['Result', 'Match', 'Schema'] },
  { label: 'Values', members: ['Arr', 'Obj', 'Str', 'Num', 'Bool', 'Random'] },
  { label: 'Data and equality', members: ['Data', 'Equal', 'Hash'] },
  { label: 'Encoding', members: ['Bytes', 'Utf8', 'Hex', 'Base64', 'Json'] },
  { label: 'Time and scheduling', members: ['DateTime', 'Clock', 'Cron', 'Schedule', 'Alarm'] },
  { label: 'Concurrency and state', members: ['Ref', 'Thunk', 'Deferred', 'Semaphore', 'Cache'] },
  { label: 'Streams and output', members: ['Stream', 'Console', 'Log', 'Logger', 'Redacted'] },
];

export function coreSectionFor(title: string) {
  return coreSections.find(section => section.members.includes(title))?.label ?? 'More';
}

/**
 * Package group for a docs entry id such as `api/str`, `api/csv`, `api/node/crypto` or `api/http`.
 * Some packages publish modules at the top level (`api/csv`), so fall back to the package file list.
 */
export function groupForId(id: string, title: string): ModuleGroup {
  const scope = id.split('/')[1];
  const pkg = companionPackages.find(p => p.id === scope) ??
    companionPackages.find(p => id.split('/').length === 2 && (p.files as readonly string[]).includes(title));
  return moduleGroups.find(group => group.id === (pkg?.id ?? 'core')) ?? moduleGroups[0]!;
}
