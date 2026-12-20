#!/usr/bin/env node
// Fails when two migrations inside the same service share a timestamp prefix.
// Knex orders migrations by file name; duplicate prefixes make ordering depend on the slug.
import { readdirSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const services = ['core', 'payment', 'notification'];

// Already applied in existing databases; renaming would make Knex treat them as new/missing.
const GRANDFATHERED = new Set([
  'core/202612070001_bookings_core.cjs',
  'core/202612070001_movies_schema.cjs',
]);

const failures = [];
for (const service of services) {
  const dir = join(root, 'services', service, 'migrations');
  if (!existsSync(dir)) continue;
  const byPrefix = new Map();
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.cjs'))) {
    const prefix = file.match(/^(\d{12,14})_/)?.[1];
    if (!prefix) {
      failures.push(`${service}/${file}: missing numeric timestamp prefix`);
      continue;
    }
    byPrefix.set(prefix, [...(byPrefix.get(prefix) ?? []), file]);
  }
  for (const [prefix, files] of byPrefix) {
    if (files.length < 2) continue;
    if (files.every((f) => GRANDFATHERED.has(`${service}/${f}`))) continue;
    failures.push(
      `${service}: duplicate prefix ${prefix}: ${files.join(', ')}`,
    );
  }
}

if (failures.length > 0) {
  console.error(
    `Migration timestamp check failed:\n- ${failures.join('\n- ')}`,
  );
  process.exit(1);
}
console.log('Migration timestamp prefixes are unique.');
