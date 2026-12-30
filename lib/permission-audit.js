/**
 * dsh-skill-market — permission-impact metadata.
 *
 * The bundled snapshot is a static, review-oriented summary of what a skill may
 * touch when it runs. It is not a security verdict and does not enforce limits.
 */
import fs from 'node:fs';

const AUDIT_URL = new URL('../data/permission-audit.json', import.meta.url);

let cache = null;

/** Drop the in-memory snapshot, mainly for tests and profile reloads. */
export function clearPermissionAuditCache() {
  cache = null;
}

/** Read and cache the bundled permission-impact snapshot. */
export function getPermissionAudit() {
  if (cache) return cache;
  const raw = JSON.parse(fs.readFileSync(AUDIT_URL, 'utf8'));
  const levels = (Array.isArray(raw.levels) ? raw.levels : [])
    .filter((entry) => entry && Number.isInteger(entry.level))
    .slice()
    .sort((left, right) => left.level - right.level);
  cache = {
    schemaVersion: raw.schemaVersion,
    basis: typeof raw.basis === 'string' ? raw.basis : '',
    levels,
    skills: raw.skills && typeof raw.skills === 'object' ? raw.skills : {},
  };
  return cache;
}

/** Look up one packable skill's permission-impact entry, or null when unassessed. */
export function permissionFor(id) {
  if (typeof id !== 'string' || id === '') return null;
  const audit = getPermissionAudit();
  const entry = audit.skills[id];
  if (!entry || !Number.isInteger(entry.level) || typeof entry.scope !== 'string' || entry.scope.trim() === '') return null;
  const definition = audit.levels.find((level) => level.level === entry.level);
  if (!definition) return null;
  return {
    level: entry.level,
    scope: entry.scope,
    color: definition.color,
    impact: definition.impact,
  };
}
