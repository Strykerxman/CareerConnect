import React from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import AppLayout from './components/AppLayout';
import Profile from './pages/Profile';
import Resumes from './pages/Resumes';
import Register from './pages/Register';
import Login from './pages/Login';
import Jobs from './pages/Jobs';
import JobDetails from './pages/JobDetails';
import MyApplications from './pages/MyApplications';
import ApplicationStats from './pages/ApplicationStats';
import SavedJobs from './pages/SavedJobs';
import Reminders from './pages/Reminders';
import Notifications from './pages/Notifications';
import RequireAuth from './components/RequireAuth';
import MyJobs from './pages/MyJobs';
import JobForm from './pages/JobForm';
import JobApplicants from './pages/JobApplicants';
import Interviews from './pages/Interviews';
import RecommendedJobs from './pages/RecommendedJobs';

function App() {
  return (
    <Routes>
      {/* Public routes */}
      <Route path="/register" element={<Register />} />
      <Route path="/login" element={<Login />} />

      {/* All pages below require authentication */}
      <Route element={<RequireAuth />}>
        <Route element={<AppLayout />}>
          <Route index element={<Navigate to="/profile" replace />} />

          {/* Shared pages: recruiters and job seekers */}
          <Route path="/profile" element={<Profile />} />
          <Route path="/jobs" element={<Jobs />} />
          <Route path="/jobs/:id" element={<JobDetails />} />
          <Route path="/applications" element={<MyApplications />} />
          <Route path="/saved-jobs" element={<SavedJobs />} />
          <Route path="/reminders" element={<Reminders />} />
          <Route path="/notifications" element={<Notifications />} />
          <Route path="/interviews" element={<Interviews />} />
          <Route path="/application-stats" element={<ApplicationStats />} />

          {/* Job-seeker-only pages */}
          <Route element={<RequireAuth role="job_seeker" />}>
            <Route path="/resumes" element={<Resumes />} />
            <Route path="/recommended-jobs" element={<RecommendedJobs />} />
            <Route path="/applications" element={<MyApplications />} />
            <Route path="/saved-jobs" element={<SavedJobs />} />
            <Route path="/reminders" element={<Reminders />} />
            <Route path="/application-stats" element={<ApplicationStats />} />
          </Route>

          {/* Recruiter-only pages */}
          <Route element={<RequireAuth role="recruiter" />}>
            <Route path="/recruiter/jobs" element={<MyJobs />} />
            <Route
              path="/recruiter/jobs/:id/applications"
              element={<JobApplicants />}
            />
            <Route
              path="/recruiter/jobs/new"
              element={<JobForm key="new" />}
            />
            <Route
              path="/recruiter/jobs/:id/edit"
              element={<JobForm key="edit" />}
            />
          </Route>
        </Route>
      </Route>
    </Routes>
  );
}

export default App;