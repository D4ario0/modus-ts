// Group order is sidebar order. Unassigned namespaces default to Core.
const categories = [
  {
    id: 'core',
    label: 'Core',
    icon: 'M3 5h18M12 5v15M8 20h8',
    members: ['Arr', 'Obj', 'Str', 'Bool'],
  },
  {
    id: 'data-structures',
    label: 'Data structures',
    icon: 'M12 3v6M5 15v-6h14v6M2 15h6v6H2zM16 15h6v6h-6zM9 1h6v4H9z',
    members: ['Map', 'Set', 'Tuple', 'NamedTuple', 'Queue', 'PriorityQueue', 'Graph', 'Trie'],
  },
  {
    id: 'schema',
    label: 'Schema',
    icon: 'M5 3h14v18H5zM8 8h8M8 13l3 3 5-5',
    members: ['Schema'],
  },
  {
    id: 'numbers',
    label: 'Numbers',
    icon: 'M3 8h18M3 16h18M10 3L6 21M18 3l-4 18',
    members: ['Num'],
  },
  {
    id: 'encoding',
    label: 'Encoding',
    icon: 'M8 5l-7 7 7 7M16 5l7 7-7 7M14 3l-4 18',
    members: ['Bytes', 'EncodingError', 'Utf8', 'Hex', 'Base45', 'Base64', 'Json', 'Toml', 'Yaml', 'Csv', 'Xml'],
  },
  {
    id: 'date-time',
    label: 'Date & time',
    icon: 'M12 7v5l4 2 M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0',
    members: ['Date', 'DateTime', 'Duration', 'Instant', 'Time'],
  },
  {
    id: 'streams',
    label: 'Streams',
    icon: 'M2 6h10a2 2 0 1 0-2-2M2 12h17a3 3 0 1 0-3-3M2 18h11a2 2 0 1 1-2 2',
    members: ['AsyncIter', 'Iter', 'TextStream'],
  },
  {
    id: 'http',
    label: 'HTTP',
    icon: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM2 12h20M12 2c3 3 4 6.5 4 10s-1 7-4 10c-3-3-4-6.5-4-10s1-7 4-10z',
    members: ['HttpClient', 'HttpError', 'HttpBody', 'MediaType', 'FormData', 'HttpStatus', 'Cookies', 'Url'],
  },
  {
    id: 'logging',
    label: 'Logging',
    icon: 'M2 4h20v16H2zM6 9l3 3-3 3M12 15h5',
    members: ['Console', 'Logger', 'LogLevel', 'LogRecord', 'Filter', 'Formatter', 'Sink'],
  },
];

const packageGroups = [
  { id: 'crypto', label: 'Crypto', icon: 'M7 11V8a5 5 0 0 1 10 0v3M5 11h14v10H5z' },
  { id: 'pki', label: 'PKI', icon: 'M4 4h16v12H4zM8 8h8M8 12h5M14 16l2 5 2-5' },
  { id: 'math', label: 'Math', icon: 'M3 8h18M3 16h18M10 3L6 21M18 3l-4 18' },
  { id: 'i18n', label: 'i18n', icon: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM2 12h20M12 2c3 3 4 6.5 4 10s-1 7-4 10c-3-3-4-6.5-4-10s1-7 4-10z' },
  { id: 'node', label: 'Node', icon: 'M12 2l9 5v10l-9 5-9-5V7zM12 22V12M3 7l9 5 9-5' },
  { id: 'browser', label: 'Browser', icon: 'M2 4h20v16H2zM2 9h20M6 6.5h.01M9 6.5h.01' },
];

export const moduleGroups = [...categories, ...packageGroups];

/** Group for a docs entry id such as `api/str` or `api/node/crypto`. */
export function groupForId(id: string, title: string) {
  const [, scope] = id.split('/');
  const overview = id.split('/').length === 2 ? { log: 'logging' }[scope!] ?? scope : undefined;
  return packageGroups.find(group => group.id === scope) ??
    categories.find(group => group.id === overview) ?? groupFor(title);
}

export function groupFor(title: string) {
  return categories.find(group => group.members.includes(title)) ?? categories[0];
}
