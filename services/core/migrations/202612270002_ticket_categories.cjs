// NULL denotes a legacy price list. Historical orders keep their unit prices.
exports.up = async (knex) => {
  const max = Math.floor(2147483647 / 208);
  await knex.raw(`
ALTER TABLE cinema_default_prices
ADD COLUMN student integer CHECK(student BETWEEN 1 AND ${max}),
ADD COLUMN student_couple integer CHECK(student_couple BETWEEN 1 AND ${max}),
ADD CONSTRAINT student_pair CHECK((student IS NULL) = (student_couple IS NULL));
ALTER TABLE price_rules ADD COLUMN student_price_vnd integer CHECK(student_price_vnd BETWEEN 1 AND ${max});
ALTER TABLE seat_hold_items ADD COLUMN is_student boolean NOT NULL DEFAULT false;
ALTER TABLE booking_seats ADD COLUMN is_student boolean NOT NULL DEFAULT false;
`);
};
exports.down = async (knex) => {
  await knex.raw(`
ALTER TABLE booking_seats DROP COLUMN is_student;
ALTER TABLE seat_hold_items DROP COLUMN is_student;
ALTER TABLE price_rules DROP COLUMN student_price_vnd;
ALTER TABLE cinema_default_prices DROP COLUMN student, DROP COLUMN student_couple;
`);
};
