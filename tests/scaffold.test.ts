import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../services/core/src/app';
import { healthSchema } from '@skycinema/contracts';
describe('Core transport contract', () => {
  it('returns validated health and a request ID', async () => {
    const res = await request(createApp()).get('/api/v1/health');
    expect(res.status).toBe(200);
    expect(healthSchema.parse(res.body).data.service).toBe('core');
    expect(res.headers['x-request-id']).toBeTruthy();
  });
  it('does not expose details for missing resources', async () => {
    const res = await request(createApp()).get('/api/v1/missing');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });
  it('rejects malformed JSON with the standard error contract', async () => {
    const res = await request(createApp())
      .post('/api/v1/missing')
      .set('Content-Type', 'application/json')
      .send('{');
    expect(res.status).toBe(400);
    expect(res.body.requestId).toBeTruthy();
  });
  it('publishes generated OpenAPI', async () => {
    const res = await request(createApp()).get('/openapi.json');
    expect(res.body.openapi).toBe('3.1.0');
    expect(res.body.paths['/api/v1/health']).toBeDefined();
  });
});
