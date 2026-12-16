exports.seed = async function (knex) {
  const cinema_id = '00000000-0000-4000-8000-000000000401';
  if (!(await knex('cinemas').where({ id: cinema_id }).first())) return;
  await knex('combos')
    .insert([
      {
        id: '00000000-0000-4000-8000-000000000801',
        cinema_id,
        code: 'SOLO',
        name: 'Combo một người',
        description: '1 bắp và 1 nước',
        price_vnd: 65000,
      },
      {
        id: '00000000-0000-4000-8000-000000000802',
        cinema_id,
        code: 'DUO',
        name: 'Combo hai người',
        description: '1 bắp lớn và 2 nước',
        price_vnd: 95000,
      },
    ])
    .onConflict()
    .ignore();
};
