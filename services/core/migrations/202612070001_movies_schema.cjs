exports.up = async function (knex) {
  await knex.raw('CREATE EXTENSION IF NOT EXISTS unaccent');
  await knex.raw('CREATE EXTENSION IF NOT EXISTS pg_trgm');

  await knex.raw(`
    CREATE OR REPLACE FUNCTION immutable_unaccent(input text)
    RETURNS text
    LANGUAGE sql
    IMMUTABLE PARALLEL SAFE STRICT
    AS $$ SELECT public.unaccent('public.unaccent'::regdictionary, input) $$
  `);

  await knex.schema.createTable('genres', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table.string('name', 50).notNullable();
    table.string('slug', 60).notNullable().unique();
    table
      .timestamp('created_at', { useTz: true })
      .notNullable()
      .defaultTo(knex.fn.now());
    table
      .timestamp('updated_at', { useTz: true })
      .notNullable()
      .defaultTo(knex.fn.now());
  });

  await knex.raw(`
    ALTER TABLE genres
    ADD CONSTRAINT chk_genres_name_not_blank CHECK (btrim(name) <> ''),
    ADD CONSTRAINT chk_genres_slug_format
      CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$')
  `);

  await knex.raw(`
    CREATE UNIQUE INDEX uq_genres_name_lower
    ON genres (LOWER(name))
  `);

  await knex.schema.createTable('movies', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table.string('title', 200).notNullable();
    table.string('original_title', 200).nullable();
    table.text('description').notNullable().defaultTo('');
    table.smallint('duration_minutes').notNullable();
    table.date('release_date').notNullable();
    table.string('age_rating', 3).notNullable();
    table.string('status', 10).notNullable().defaultTo('draft');
    table.string('poster_url', 500).nullable();
    table.string('backdrop_url', 500).nullable();
    table.string('trailer_url', 500).nullable();
    table.string('director', 200).nullable();
    table.string('cast_members', 500).nullable();
    table.smallint('featured_rank').nullable();
    table
      .timestamp('created_at', { useTz: true })
      .notNullable()
      .defaultTo(knex.fn.now());
    table
      .timestamp('updated_at', { useTz: true })
      .notNullable()
      .defaultTo(knex.fn.now());
  });

  await knex.raw(`
    ALTER TABLE movies
    ADD CONSTRAINT chk_movies_title_not_blank CHECK (btrim(title) <> ''),
    ADD CONSTRAINT chk_movies_duration CHECK (duration_minutes BETWEEN 1 AND 600),
    ADD CONSTRAINT chk_movies_age_rating
      CHECK (age_rating IN ('P', 'K', 'T13', 'T16', 'T18')),
    ADD CONSTRAINT chk_movies_status
      CHECK (status IN ('draft', 'active', 'inactive')),
    ADD CONSTRAINT chk_movies_featured_rank
      CHECK (featured_rank IS NULL OR featured_rank BETWEEN 1 AND 20)
  `);

  await knex.raw(`
    ALTER TABLE movies
    ADD COLUMN search_text text GENERATED ALWAYS AS (
      LOWER(immutable_unaccent(title || ' ' || COALESCE(original_title, '')))
    ) STORED
  `);

  await knex.raw(`
    CREATE INDEX idx_movies_search_text_trgm
    ON movies USING GIN (search_text gin_trgm_ops)
  `);

  await knex.raw(`
    CREATE INDEX idx_movies_status_release_date
    ON movies (status, release_date)
  `);

  await knex.raw(`
    CREATE INDEX idx_movies_featured_rank
    ON movies (featured_rank)
    WHERE featured_rank IS NOT NULL AND status = 'active'
  `);

  await knex.schema.createTable('movie_genres', (table) => {
    table
      .uuid('movie_id')
      .notNullable()
      .references('id')
      .inTable('movies')
      .onDelete('CASCADE');
    table
      .uuid('genre_id')
      .notNullable()
      .references('id')
      .inTable('genres')
      .onDelete('RESTRICT');
    table.primary(['movie_id', 'genre_id']);
  });

  await knex.raw(`
    CREATE INDEX idx_movie_genres_genre_id
    ON movie_genres (genre_id)
  `);
};

exports.down = async function (knex) {
  await knex.schema.dropTableIfExists('movie_genres');
  await knex.schema.dropTableIfExists('movies');
  await knex.schema.dropTableIfExists('genres');
  await knex.raw('DROP FUNCTION IF EXISTS immutable_unaccent(text)');
};
