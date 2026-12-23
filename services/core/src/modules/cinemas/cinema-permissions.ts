import type { RequestHandler } from 'express';
import type { Knex } from 'knex';
import { createKnexAuthRepository, createRequireCurrentAccess } from '../auth';

// A JWT can outlive an account lock, a role change or a cinema reassignment.
export function requireCurrentCinemaAccess(db: Knex): RequestHandler {
  return createRequireCurrentAccess(createKnexAuthRepository(db));
}
