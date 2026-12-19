import type { Knex } from 'knex';

// Once scheduled, the room interval is authoritative even if the movie is edited.
export function screeningDuration(db: Knex) {
  return db.raw<number>(
    'extract(epoch from (s.ends_at - s.starts_at))::integer / 60',
  );
}
