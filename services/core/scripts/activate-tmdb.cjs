require('dotenv').config();
const knex = require('knex');

function candidates(db) {
  return db('movies')
    .where('status', 'draft')
    .whereNotNull('tmdb_id')
    .whereRaw("coalesce(description, '') !~ '^[[:space:]]*$'")
    .whereExists(function () {
      this.select(db.raw('1'))
        .from('movie_genres')
        .whereColumn('movie_genres.movie_id', 'movies.id');
    });
}

async function activateMovies(db, apply = false) {
  const rows = await candidates(db)
    .orderBy('tmdb_id')
    .select('id', 'tmdb_id', 'title', 'age_rating');
  if (!apply || !rows.length) return { movies: rows, activated: 0 };
  // Recheck status and description at update time; never reactivate inactive movies.
  const updated = await candidates(db)
    .whereIn(
      'id',
      rows.map((row) => row.id),
    )
    .update({ status: 'active', updated_at: db.fn.now() })
    .returning('id');
  return { movies: rows, activated: updated.length };
}

async function run() {
  const args = process.argv.slice(2);
  if (args.some((arg) => arg !== '--apply') || args.length > 1)
    throw Error('Dùng movies:activate-tmdb [--apply]');
  if (!process.env.DATABASE_URL) throw Error('Cần DATABASE_URL của Core');
  const db = knex(require('../knexfile.cjs'));
  try {
    const apply = args.includes('--apply');
    const result = await activateMovies(db, apply);
    for (const movie of result.movies)
      console.log(
        JSON.stringify({
          tmdbId: movie.tmdb_id,
          title: movie.title,
          ageRating: movie.age_rating,
        }),
      );
    console.log(
      JSON.stringify({
        mode: apply ? 'apply' : 'preview',
        eligible: result.movies.length,
        activated: result.activated,
      }),
    );
  } finally {
    await db.destroy();
  }
}
module.exports = { activateMovies };
if (require.main === module)
  run().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
