exports.seed = async function (knex) {
  await knex('scaffold_metadata')
    .insert({ key: 'service', value: 'core' })
    .onConflict('key')
    .merge();
};
