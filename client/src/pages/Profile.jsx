import React, { useEffect, useState } from 'react';
import { request } from '../apiClient';
import LocationAutocomplete from '../components/LocationAutocomplete';

const BIO_LIMIT = 500;

function Profile() {
  const [profile, setProfile] = useState({
    fullName: '', headline: '', location: '', phone: '', bio: '',
    skills: '', linkedinUrl: '', companyName: ''
  });
  const [role, setRole] = useState('job_seeker');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [banner, setBanner] = useState(null);


  useEffect(() => {
    const controller = new AbortController();

    async function loadProfile() {
      try {
        setLoading(true);

        const data = await request('/api/profile', {
          signal: controller.signal,
          errorMessage: 'Unable to load profile.'
        });

        if (controller.signal.aborted) return;

        const p = data.profile;

        setRole(data.role || 'job_seeker');

        setProfile({
          fullName: p.full_name || '',
          headline: p.headline || '',
          location: p.location || '',
          phone: p.phone || '',
          bio: p.bio || '',
          skills: Array.isArray(p.skills)
            ? p.skills.join(', ')
            : '',
          linkedinUrl: p.linkedin_url || '',
          companyName: p.company_name || ''
        });

      } catch (error) {
        if (!controller.signal.aborted) {
          setBanner({
            type: 'error',
            message: error.message
          });
        }

      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    loadProfile();

    return () => controller.abort();
  }, []);


  function handleChange(event) {
    const { name, value } = event.target;
    setProfile(previous => ({ ...previous, [name]: value }));
  }


  async function handleSubmit(event) {
    event.preventDefault();

    setSaving(true);
    setBanner(null);

    const skills = profile.skills
      .split(',')
      .map(s => s.trim())
      .filter(Boolean);

    try {
      await request('/api/profile', {
        method: 'PUT',
        body: {
          fullName: profile.fullName,
          headline: profile.headline,
          location: profile.location,
          phone: profile.phone,
          bio: profile.bio,
          skills: role === 'job_seeker' ? skills : [],
          linkedinUrl: profile.linkedinUrl,
          companyName: role === 'recruiter'
            ? profile.companyName
            : ''
        },
        errorMessage: 'Unable to save profile.'
      });

      setBanner({
        type: 'success',
        message: 'Profile saved successfully.'
      });

    } catch (error) {
      setBanner({
        type: 'error',
        message: error.message
      });

    } finally {
      setSaving(false);
    }
  }



  if (loading) {
    return (
      <div className="page">
        <p role="status">Loading profile...</p>
      </div>
    );
  }

  const initials = profile.fullName
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(name => name.charAt(0).toUpperCase())
    .join('') || '?';

  const skillsList = profile.skills
    .split(',')
    .map(skill => skill.trim())
    .filter(Boolean);

  return (
    <div className="page profile-page">

      <div className="page-header">
        <h1>My Profile</h1>
        <p>
          Keep your personal and professional information up to date.
        </p>
      </div>

      {/* Profile overview */}
      <section className="card profile-overview">

        <div className="profile-cover" />

        <div className="profile-overview-content">

          <div className="profile-avatar" aria-hidden="true">
            {initials}
          </div>

          <div className="profile-identity">
            <h2>{profile.fullName || 'Your name'}</h2>

            <p className="profile-headline">
              {profile.headline || 'Add a professional headline'}
            </p>

            {profile.location && (
              <p className="profile-location">
                {profile.location}
              </p>
            )}

            {role === 'recruiter' && profile.companyName && (
              <p className="profile-location">
                {profile.companyName}
              </p>
            )}
          </div>

          <span className="profile-role">
            {role === 'recruiter'
              ? 'Recruiter profile'
              : 'Job seeker profile'}
          </span>

        </div>
      </section>

      {banner && (
        <div
          className={`banner ${banner.type}`}
          role="alert"
        >
          {banner.message}
        </div>
      )}

      <form
        className="card profile-form"
        onSubmit={handleSubmit}
      >

        {/* Personal information */}
        <section className="profile-form-section">

          <div className="profile-section-header">
            <h2>Personal Information</h2>
            <p>Manage your name and contact information.</p>
          </div>

          <div className="form-grid">

            <div className="form-group">
              <label htmlFor="location">Location</label>

              <LocationAutocomplete
                id="location"
                value={profile.location}
                onChange={location =>
                  setProfile(previous => ({
                    ...previous,
                    location
                  }))
                }
              />
            </div>

            <div className="form-group">
              <label htmlFor="location">Location</label>
              <input
                id="location"
                name="location"
                value={profile.location}
                onChange={handleChange}
                placeholder="Montreal, QC"
              />
            </div>

            <div className="form-group">
              <label htmlFor="phone">Phone</label>
              <input
                id="phone"
                name="phone"
                type="tel"
                value={profile.phone}
                onChange={handleChange}
              />
            </div>

            <div className="form-group">
              <label htmlFor="linkedinUrl">LinkedIn</label>
              <input
                id="linkedinUrl"
                name="linkedinUrl"
                type="url"
                value={profile.linkedinUrl}
                onChange={handleChange}
                placeholder="https://linkedin.com/in/..."
              />
            </div>

          </div>
        </section>

        {/* Professional information */}
        <section className="profile-form-section">

          <div className="profile-section-header">
            <h2>Professional Information</h2>
            <p>Showcase your background and experience.</p>
          </div>

          <div className="form-grid">

            <div className="form-group full-width">
              <label htmlFor="headline">Headline</label>
              <input
                id="headline"
                name="headline"
                value={profile.headline}
                onChange={handleChange}
                placeholder="Computer Engineering Student"
              />
            </div>

            {role === 'job_seeker' && (
              <div className="form-group full-width">

                <label htmlFor="skills">Skills</label>

                <input
                  id="skills"
                  name="skills"
                  value={profile.skills}
                  onChange={handleChange}
                  placeholder="Java, C++, JavaScript, Python"
                />

                <span className="field-help">
                  Separate skills with commas.
                </span>

                {skillsList.length > 0 && (
                  <div className="profile-skills">
                    {skillsList.map((skill, index) => (
                      <span
                        className="profile-skill"
                        key={`${skill}-${index}`}
                      >
                        {skill}
                      </span>
                    ))}
                  </div>
                )}

              </div>
            )}

            {role === 'recruiter' && (
              <div className="form-group full-width">
                <label htmlFor="companyName">Company</label>
                <input
                  id="companyName"
                  name="companyName"
                  value={profile.companyName}
                  onChange={handleChange}
                  placeholder="Company name"
                />
              </div>
            )}

            <div className="form-group full-width">

              <div className="label-row">
                <label htmlFor="bio">About</label>

                <span
                  className={
                    profile.bio.length >= BIO_LIMIT
                      ? 'character-count limit'
                      : 'character-count'
                  }
                >
                  {profile.bio.length}/{BIO_LIMIT}
                </span>
              </div>

              <textarea
                id="bio"
                name="bio"
                rows="6"
                maxLength={BIO_LIMIT}
                value={profile.bio}
                onChange={handleChange}
                placeholder="Tell recruiters a little about yourself..."
              />

            </div>
          </div>
        </section>

        <div className="profile-form-footer">

          <p>
            Review your information before saving.
          </p>

          <button
            className="button primary"
            type="submit"
            disabled={saving}
          >
            {saving ? 'Saving...' : 'Save Profile'}
          </button>

        </div>

      </form>
    </div>
  );
}

export default Profile;
