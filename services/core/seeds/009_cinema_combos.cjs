const demoId = (suffix) =>
  '00000000-0000-4000-8000-' + String(suffix).padStart(12, '0');

exports.seed = async function (knex) {
  const venues = [
    { id: demoId(402), solo: 60000, duo: 90000, firstId: 803 },
    { id: demoId(403), solo: 65000, duo: 95000, firstId: 805 },
  ];
  const existing = await knex('cinemas')
    .whereIn(
      'id',
      venues.map((venue) => venue.id),
    )
    .pluck('id');
  const combos = venues
    .filter(({ id }) => existing.includes(id))
    .flatMap(({ id, solo, duo, firstId }) => [
      {
        id: demoId(firstId),
        cinema_id: id,
        code: 'SOLO',
        name: 'Combo một người',
        description: '1 bắp và 1 nước',
        price_vnd: solo,
      },
      {
        id: demoId(firstId + 1),
        cinema_id: id,
        code: 'DUO',
        name: 'Combo hai người',
        description: '1 bắp lớn và 2 nước',
        price_vnd: duo,
      },
    ]);
  if (combos.length) await knex('combos').insert(combos).onConflict().ignore();
};
