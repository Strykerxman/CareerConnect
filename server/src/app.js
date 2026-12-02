const express = require('express');
const cors = require('cors');

function createApp() {
  const app = express();
  app.use(cors({ origin: process.env.CLIENT_ORIGIN || 'http://localhost:5173' }));
  app.use(express.json({ limit: '100kb' }));

  app.get('/', (req, res) => res.json({ app: "CareerConnect", desc: "A web-based platform designed to help job seekers manage their job search activities."}))
  app.get('/api/health', (req, res) => res.json({ status: 'ok' }));
  app.use('/api/auth', require('./routes/auth'));
  app.use('/api/profile', require('./routes/profile'));
  app.use('/api/resume', require('./routes/resume'));
  app.use('/api/jobs', require('./routes/jobs'));
  app.use('/api/recruiter/jobs', require('./routes/recruiterJobs'));
  app.use('/api/applications', require('./routes/applications'));
  app.use('/api/saved-jobs', require('./routes/savedJobs'));
  app.use('/api/reminders', require('./routes/reminders')); // Task 13.2 - Application deadline reminders
  app.use('/api/notifications', require('./routes/notifications')); // Task 16.2 - In-app notifications
  app.use('/api/interviews', require('./routes/interviews'));
  app.use('/api/recommendations', require('./routes/recommendations')); // Task 17.3 - AI job recommendations

  app.use((req, res) => res.status(404).json({ error: 'Not found.' }));
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    console.error(err);
    res.status(err.status || 500).json({ error: err.status ? err.message : 'Something went wrong on the server.' });
  });
  return app;
}

module.exports = { createApp };
