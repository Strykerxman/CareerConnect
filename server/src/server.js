require('dotenv').config();
const { createApp } = require('./app');
const { getDb } = require('./db');

const PORT = process.env.PORT || 4000;
const db = getDb();
if (process.argv.includes('--demo-jobs')) {
  const { seedJobs } = require('../scripts/seedJobs');
  const added = seedJobs(db);
  if (added) console.log(`Added ${added} sample job postings.`);
}
createApp().listen(PORT, () => console.log(`CareerConnect API listening on http://localhost:${PORT}`));
