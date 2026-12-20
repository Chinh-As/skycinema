exports.up = async function (knex) {
  await knex.raw(`
    DELETE FROM user_cinema_assignments uca
    WHERE NOT EXISTS (
      SELECT 1 FROM cinemas c WHERE c.id = uca.cinema_id
    );
  `);

  await knex.raw(`
    DO $$
    BEGIN
      IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'fk_user_cinema_assignments_cinema_id'
          AND conrelid = 'user_cinema_assignments'::regclass
      ) THEN
        ALTER TABLE user_cinema_assignments
          ADD CONSTRAINT fk_user_cinema_assignments_cinema_id
          FOREIGN KEY (cinema_id) REFERENCES cinemas(id) ON DELETE CASCADE;
      END IF;
    END $$;
  `);
};

exports.down = async function (knex) {
  await knex.raw(`
    ALTER TABLE user_cinema_assignments
      DROP CONSTRAINT IF EXISTS fk_user_cinema_assignments_cinema_id;
  `);
};
