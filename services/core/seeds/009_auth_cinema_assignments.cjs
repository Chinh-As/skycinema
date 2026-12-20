const { DEMO_CINEMA_ASSIGNMENTS } = require('../scripts/auth-demo-data.cjs');

/**
 * Ensures demo staff/manager cinema assignments exist once demo cinemas
 * have been seeded (required after fk_user_cinema_assignments_cinema_id).
 */
exports.seed = async function (knex) {
  if (DEMO_CINEMA_ASSIGNMENTS.length === 0) return;
  const userIds = [...new Set(DEMO_CINEMA_ASSIGNMENTS.map((a) => a.user_id))];
  const cinemaIds = [
    ...new Set(DEMO_CINEMA_ASSIGNMENTS.map((a) => a.cinema_id)),
  ];
  const [existingUsers, existingCinemas] = await Promise.all([
    knex('users').whereIn('id', userIds).pluck('id'),
    knex('cinemas').whereIn('id', cinemaIds).pluck('id'),
  ]);
  const userSet = new Set(existingUsers);
  const cinemaSet = new Set(existingCinemas);
  const rows = DEMO_CINEMA_ASSIGNMENTS.filter(
    (a) => userSet.has(a.user_id) && cinemaSet.has(a.cinema_id),
  );
  if (rows.length > 0) {
    await knex('user_cinema_assignments')
      .insert(rows)
      .onConflict(['user_id', 'cinema_id'])
      .ignore();
  }
};
