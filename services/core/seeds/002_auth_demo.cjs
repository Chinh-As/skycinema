const bcrypt = require('bcrypt');
const {
  DEMO_PLAIN_PASSWORD,
  DEMO_ROLES,
  DEMO_USERS,
  DEMO_CINEMA_ASSIGNMENTS,
} = require('../scripts/auth-demo-data.cjs');

/**
 * Non-destructive seed: creates missing demo roles/users/assignments only.
 * Existing accounts (including modified passwords, roles, or locked status) are preserved.
 * Use `npm run db:reset-demo -w @skycinema/core` to explicitly reset demo accounts.
 */
exports.seed = (knex) => seedDemoUsers(knex, DEMO_PLAIN_PASSWORD);
exports.seedDemoUsers = seedDemoUsers;

async function seedDemoUsers(knex, password) {
  await knex('roles').insert(DEMO_ROLES).onConflict('code').ignore();

  const demoIds = DEMO_USERS.map((user) => user.id);
  const demoEmails = DEMO_USERS.map((user) => user.email.toLowerCase());

  const existingUsers = await knex('users')
    .select('id', knex.raw('LOWER(email) as email_lower'))
    .whereIn('id', demoIds)
    .orWhereIn(knex.raw('LOWER(email)'), demoEmails);

  const existingIds = new Set(existingUsers.map((row) => row.id));
  const existingEmails = new Set(existingUsers.map((row) => row.email_lower));

  const missingUsers = DEMO_USERS.filter(
    (user) =>
      !existingIds.has(user.id) &&
      !existingEmails.has(user.email.toLowerCase()),
  );

  if (missingUsers.length === 0) {
    return;
  }

  const now = new Date();
  const demoPasswordHash = await bcrypt.hash(password, 10);

  await knex('users')
    .insert(
      missingUsers.map((user) => ({
        ...user,
        password_hash: demoPasswordHash,
        status: 'active',
        email_verified_at: now,
      })),
    )
    .onConflict('id')
    .ignore();

  const newlyInsertedIds = new Set(missingUsers.map((user) => user.id));
  const assignmentsToCreate = DEMO_CINEMA_ASSIGNMENTS.filter((assignment) =>
    newlyInsertedIds.has(assignment.user_id),
  );

  if (assignmentsToCreate.length > 0) {
    const cinemaIds = [...new Set(assignmentsToCreate.map((a) => a.cinema_id))];
    const existingCinemas = await knex('cinemas')
      .whereIn('id', cinemaIds)
      .pluck('id');
    const existingCinemaSet = new Set(existingCinemas);
    const validAssignments = assignmentsToCreate.filter((a) =>
      existingCinemaSet.has(a.cinema_id),
    );
    if (validAssignments.length > 0) {
      await knex('user_cinema_assignments')
        .insert(validAssignments)
        .onConflict(['user_id', 'cinema_id'])
        .ignore();
    }
  }
}
