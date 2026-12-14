// Group order is sidebar order. Unassigned namespaces default to Core.
const categories = [
  {
    id: 'core',
    label: 'Core',
    icon: 'M3 5h18M12 5v15M8 20h8',
    members: ['Arr', 'Obj', 'Str', 'Bool'],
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
    members: ['Num', 'BigInt', 'BigDecimal', 'Rational'],
  },
  {
    id: 'encoding',
    label: 'Encoding',
    icon: 'M8 5l-7 7 7 7M16 5l7 7-7 7M14 3l-4 18',
    members: ['Bytes', 'Utf8', 'Hex', 'Base64', 'Json', 'Toml', 'Yaml', 'Csv', 'Xml'],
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
    members: ['HttpClient', 'HttpBody', 'HttpStatus', 'Cookies', 'Url', 'UrlParams'],
  },
  {
    id: 'crypto',
    label: 'Crypto & random',
    icon: 'M7 11V8a5 5 0 0 1 10 0v3M5 11h14v10H5z',
    members: ['Aead', 'Cipher', 'CryptoError', 'Digest', 'Kdf', 'KeyAgreement', 'KeyFormat', 'KeyWrap', 'Mac', 'Password', 'SecureRandom', 'Signature', 'WebCrypto', 'Random'],
  },
  {
    id: 'logging',
    label: 'Logging',
    icon: 'M2 4h20v16H2zM6 9l3 3-3 3M12 15h5',
    members: ['Console', 'Logger', 'LogLevel'],
  },
];

const packageGroups = [
  { id: 'extras', label: 'Extras', icon: 'M12 2l10 5v10l-10 5-10-5V7zM2 7l10 5 10-5M12 12v10' },
  { id: 'node', label: 'Node', icon: 'M12 2l9 5v10l-9 5-9-5V7zM12 22V12M3 7l9 5 9-5' },
  { id: 'browser', label: 'Browser', icon: 'M2 4h20v16H2zM2 9h20M6 6.5h.01M9 6.5h.01' },
];

export const moduleGroups = [...categories, ...packageGroups];

/** Group for a docs entry id such as `api/str` or `api/node/crypto`. */
export function groupForId(id: string, title: string) {
  const [, scope] = id.split('/');
  return packageGroups.find(group => group.id === scope) ?? groupFor(title);
}

export function groupFor(title: string) {
  return categories.find(group => group.members.includes(title)) ?? categories[0];
}
