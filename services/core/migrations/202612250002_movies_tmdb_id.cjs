exports.up = async function (knex) {
  await knex.schema.alterTable('movies', (table) => {
    table.integer('tmdb_id').unique();
  });
  await knex.raw(
    'ALTER TABLE movies ADD CONSTRAINT movies_tmdb_id_positive CHECK (tmdb_id > 0)',
  );
};

exports.down = async function (knex) {
  await knex.schema.alterTable('movies', (table) => {
    table.dropColumn('tmdb_id');
  });
};
