import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { openapi as core } from '../services/core/src/openapi.ts';
import { openapi as payment } from '../services/payment/src/openapi.ts';
import { openapi as notification } from '../services/notification/src/openapi.ts';

const dir = resolve('tmp/openapi');
mkdirSync(dir, { recursive: true });
const files: string[] = [];
for (const [service, document] of [
  ['core', core],
  ['payment', payment],
  ['notification', notification],
] as const) {
  if (document.openapi !== '3.1.0')
    throw Error(service + ': expected OpenAPI 3.1');
  for (const [path, item] of Object.entries(document.paths ?? {})) {
    for (const method of ['get', 'post', 'put', 'patch', 'delete'] as const) {
      const operation = item?.[method];
      if (!operation) continue;
      if (
        !Object.keys(operation.responses ?? {}).some((status) =>
          /^[23]\d\d$/.test(status),
        )
      )
        throw Error(
          service +
            ' ' +
            method +
            ' ' +
            path +
            ': missing success or redirect response',
        );
    }
  }
  const file = resolve(dir, service + '.json');
  writeFileSync(file, JSON.stringify(document, null, 2));
  files.push(file);
}
const cli = resolve('node_modules/@redocly/cli/bin/cli.js');
const result = spawnSync(
  process.execPath,
  [cli, 'lint', ...files, '--config', 'redocly.yaml'],
  { stdio: 'inherit' },
);
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
