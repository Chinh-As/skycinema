import { openapi as core } from '../services/core/src/openapi.ts';
import { openapi as payment } from '../services/payment/src/openapi.ts';
import { openapi as notification } from '../services/notification/src/openapi.ts';

const documents = [
  ['core', core],
  ['payment', payment],
  ['notification', notification],
] as const;

const errors: string[] = [];
for (const [service, document] of documents) {
  const record = document as unknown as Record<string, unknown>;
  if (record.openapi !== '3.1.0') {
    errors.push(`${service}: expected OpenAPI 3.1.0`);
  }
  if (!record.info || typeof record.info !== 'object') {
    errors.push(`${service}: missing info`);
  }
  const paths = record.paths;
  if (!paths || typeof paths !== 'object' || Object.keys(paths).length === 0) {
    errors.push(`${service}: document has no paths`);
  }
}

if (errors.length > 0) {
  for (const error of errors) console.error(error);
  process.exitCode = 1;
} else {
  console.log(`Validated ${documents.length} OpenAPI 3.1 documents.`);
}
