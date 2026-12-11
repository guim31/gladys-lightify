// -----------------------------------------------------------------------------
// Integration configuration: defaults (they mirror the `default` values of the
// manifest `config_schema`, see test/manifest.test.js) and normalization, so
// the rest of the code never deals with strings, blanks or `undefined`.
// -----------------------------------------------------------------------------

import { PORT } from './protocol.js';

export const LANGUAGES = ['en', 'fr', 'de', 'es'];
export const INTERVALS = ['5', '10', '30', '60'];
export const TRANSITIONS = ['0', '0.5', '1', '2', '5'];

export const DEFAULT_CONFIG = {
  host: '',
  interval: '10',
  import_groups: true,
  groups: '',
  transition: '0.5',
  language: 'fr',
};

const HOST = /^[a-zA-Z0-9]([a-zA-Z0-9.-]{0,251}[a-zA-Z0-9])?$/;

function parseHost(raw) {
  const host = typeof raw === 'string' ? raw.trim() : '';
  return HOST.test(host) ? host : '';
}

/**
 * The groups to import: empty means every group; otherwise group numbers or
 * names, separated by commas (names compared without case).
 */
export function parseGroupFilter(raw) {
  const entries = (typeof raw === 'string' ? raw : '')
    .split(/[,;\n]/)
    .map((entry) => entry.trim())
    .filter(Boolean);
  return entries.length === 0 ? null : entries.map((entry) => entry.toLowerCase());
}

/** Whether a group passes the filter. */
export function groupWanted(filter, group) {
  return (
    filter === null ||
    filter.includes(String(group.number)) ||
    filter.includes(group.name.toLowerCase())
  );
}

/**
 * @param {Record<string, unknown>} raw the configuration returned by the SDK
 */
export function normalizeConfig(raw = {}) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const pick = (key, list) =>
    list.includes(String(source[key])) ? String(source[key]) : DEFAULT_CONFIG[key];
  const hostText = typeof source.host === 'string' ? source.host.trim() : '';
  const host = parseHost(hostText);
  return {
    host,
    invalidHost: hostText !== '' && host === '',
    port: PORT,
    intervalSeconds: Number(pick('interval', INTERVALS)),
    importGroups: ![false, 'false'].includes(source.import_groups),
    groupFilter: parseGroupFilter(source.groups),
    transition: Number(pick('transition', TRANSITIONS)),
    language: LANGUAGES.includes(source.language) ? source.language : DEFAULT_CONFIG.language,
  };
}
