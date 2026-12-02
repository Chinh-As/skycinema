exports.seed = async function (knex) {
  await knex('scaffold_metadata')
    .insert({ key: 'service', value: 'payment' })
    .onConflict('key')
    .merge();
};
