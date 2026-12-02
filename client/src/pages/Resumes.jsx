import React, { useEffect, useRef, useState } from 'react';
import ResumeFeedback from '../components/ResumeFeedback';
import ResumePreview from '../components/ResumePreview';

const API_URL = 'http://localhost:4000';


function ResumeIcon({ name, size = 18 }) {
  const paths = {
    upload: (
      <>
        <path d="M12 16V4" />
        <path d="m7 9 5-5 5 5" />
        <path d="M4 16v4h16v-4" />
      </>
    ),
    file: (
      <>
        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z" />
        <path d="M14 2v6h6M8 13h8M8 17h8" />
      </>
    ),
    eye: (
      <>
        <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
        <circle cx="12" cy="12" r="3" />
      </>
    ),
    download: (
      <>
        <path d="M12 3v12m-5-5 5 5 5-5" />
        <path d="M4 16v5h16v-5" />
      </>
    ),
    sparkles: (
      <>
        <path d="m12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5Z" />
        <path d="M5 3v4M3 5h4M19 17v4M17 19h4" />
      </>
    ),
    star: (
      <path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9Z" />
    ),
    trash: (
      <>
        <path d="M3 6h18M8 6V3h8v3M5 6l1 15h12l1-15" />
        <path d="M10 10v7M14 10v7" />
      </>
    ),
    check: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="m8 12 3 3 5-6" />
      </>
    ),
    folder: (
      <path d="M3 7V5h7l2 2h9v13H3Z" />
    )
  };

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name]}
    </svg>
  );
}



function Resumes() {
  const [resumes, setResumes] = useState([]);
  const [selectedFile, setSelectedFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [dragging, setDragging] = useState(false);
  const [banner, setBanner] = useState(null);
  const [feedback, setFeedback] = useState(null);
  const [preview, setPreview] = useState(null);
  const fileInput = useRef(null);
  const token = localStorage.getItem('token');

  async function loadResumes() {
    try {
      setLoading(true);
      const response = await fetch(`${API_URL}/api/resume`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Unable to load resumes.');
      setResumes(data.resumes || []);
    } catch (error) {
      setBanner({ type: 'error', message: error.message });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { loadResumes(); }, []);

  // Free the PDF preview's memory when it is closed or replaced.
  useEffect(() => () => {
    if (preview?.pdfUrl) window.URL.revokeObjectURL(preview.pdfUrl);
  }, [preview]);

  function selectFile(file) {
    if (!file) return;
    setSelectedFile(file);
    setBanner(null);
  }

  function handleDrop(event) {
    event.preventDefault();
    setDragging(false);
    selectFile(event.dataTransfer.files[0]);
  }

  async function uploadResume() {
    if (!selectedFile) {
      setBanner({ type: 'error', message: 'Please select a resume first.' });
      return;
    }
    const formData = new FormData();
    formData.append('resume', selectedFile);

    try {
      setUploading(true);
      setBanner(null);
      const response = await fetch(`${API_URL}/api/resume`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: formData
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Resume upload failed.');
      setSelectedFile(null);
      if (fileInput.current) fileInput.current.value = '';
      setBanner({ type: 'success', message: 'Resume uploaded successfully.' });
      await loadResumes();
    } catch (error) {
      setBanner({ type: 'error', message: error.message });
    } finally {
      setUploading(false);
    }
  }

  async function makePrimary(id) {
    console.log('Making resume primary:', id);
    setBanner(null);

    try {
      const response = await fetch(
        `${API_URL}/api/resume/${id}/primary`,
        {
          method: 'PUT',
          headers: {
            Authorization: `Bearer ${token}`
          }
        }
      );

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(
          data.error || `Unable to change primary resume (${response.status}).`
        );
      }

      await loadResumes();

      setBanner({
        type: 'success',
        message: 'Primary resume updated.'
      });

    } catch (error) {
      console.error('Make Primary failed:', error);

      setBanner({
        type: 'error',
        message: error.message
      });
    }
  }

  async function deleteResume(resume) {
    if (!window.confirm(`Are you sure you want to delete "${resume.original_name}"?`)) return;
    try {
      const response = await fetch(`${API_URL}/api/resume/${resume.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Unable to delete resume.');
      setBanner({ type: 'success', message: 'Resume deleted.' });
      await loadResumes();
    } catch (error) {
      setBanner({ type: 'error', message: error.message });
    }
  }

  async function downloadResume(resume) {
    try {
      const response = await fetch(`${API_URL}/api/resume/${resume.id}/download`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || 'Unable to download resume.');
      }
      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = resume.original_name;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (error) {
      setBanner({ type: 'error', message: error.message });
    }
  }

  // US-05 / Task 05-01 — Show a resume on the page without downloading it.
  async function viewResume(resume) {
    setPreview({ resumeId: resume.id, loading: true });
    try {
      const response = await fetch(`${API_URL}/api/resume/${resume.id}/view`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error || 'Unable to display this resume.');
      }
      if (response.headers.get('Content-Type')?.includes('application/pdf')) {
        const blob = await response.blob();
        setPreview({ resumeId: resume.id, pdfUrl: window.URL.createObjectURL(blob) });
      } else {
        setPreview({ resumeId: resume.id, html: await response.text() });
      }
    } catch (error) {
      setPreview({
        resumeId: resume.id,
        error: error.message === 'Failed to fetch' ? 'Unable to reach the server. Please try again.' : error.message
      });
    }
  }

  // US-15 / Task 15.3 — Request AI feedback for one resume.
  async function requestFeedback(resume) {
    setFeedback({ resumeId: resume.id, loading: true });
    try {
      const response = await fetch(`${API_URL}/api/resume/${resume.id}/feedback`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Unable to analyze this resume.');
      setFeedback({ resumeId: resume.id, feedback: data.feedback });
    } catch (error) {
      setFeedback({
        resumeId: resume.id,
        error: error.message === 'Failed to fetch' ? 'Unable to reach the server. Please try again.' : error.message
      });
    }
  }

  function formatSize(bytes) {
    if (!bytes) return '0 KB';
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  function formatDate(date) {
    if (!date) return '';
    return new Date(`${date} UTC`).toLocaleDateString();
  }



  return (
    <div className="page resumes-page">

      <header className="resume-page-header">
        <h1>My Resumes</h1>
        <p>
          Manage your professional documents and improve
          your applications.
        </p>
      </header>

      {banner && (
        <div
          className={`banner ${banner.type}`}
          role="alert"
        >
          {banner.message}
        </div>
      )}

      {/* Resume upload */}
      <section aria-label="Upload a Resume">

        <div
          className={`drop-zone ${dragging ? 'dragging' : ''}`}
          onDragEnter={event => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragOver={event => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
        >

          <div className="resume-upload-icon">
            <ResumeIcon name="upload" size={30} />
          </div>

          <h2>Drag and drop your resume here</h2>

          <p>PDF or DOCX, maximum 5 MB</p>

          <button
            type="button"
            className="button primary resume-choose-button"
            onClick={() => fileInput.current?.click()}
            disabled={uploading}
          >
            <ResumeIcon name="folder" />
            Choose File
          </button>

          <input
            ref={fileInput}
            className="hidden-file-input"
            type="file"
            accept=".pdf,.docx"
            onChange={event =>
              selectFile(event.target.files[0])
            }
          />

        </div>

        {selectedFile && (
          <div className="selected-file">

            <div className="selected-document">
              <ResumeIcon name="file" size={25} />

              <div>
                <strong>{selectedFile.name}</strong>
                <span>{formatSize(selectedFile.size)}</span>
              </div>
            </div>

            <button
              type="button"
              className="button primary"
              onClick={uploadResume}
              disabled={uploading}
            >
              {uploading ? 'Uploading...' : 'Upload'}
            </button>

          </div>
        )}

      </section>

      {/* Document library */}
      <section className="resume-library">

        <div className="resume-library-header">
          <h2>Your documents</h2>

          {!loading && (
            <span>
              {resumes.length}{' '}
              {resumes.length === 1 ? 'resume' : 'resumes'}
            </span>
          )}
        </div>

        {loading ? (
          <p role="status">Loading resumes...</p>
        ) : resumes.length === 0 ? (
          <div className="card empty-state">
            <ResumeIcon name="file" size={40} />
            <h3>No resumes yet</h3>
            <p>Upload your first resume above.</p>
          </div>
        ) : (
          <div className="resume-list">

            {resumes.map(resume => {
              const isPdf = resume.original_name
                .toLowerCase()
                .endsWith('.pdf');

              return (
                <article
                  className="resume-document-card"
                  key={resume.id}
                >

                  {/* Document information */}
                  <div className="resume-document-header">

                    <div
                      className={`resume-file-icon ${isPdf ? 'pdf' : 'docx'
                        }`}
                    >
                      <ResumeIcon name="file" size={26} />
                      <span>{isPdf ? 'PDF' : 'DOCX'}</span>
                    </div>

                    <div className="resume-document-info">

                      <strong>
                        {resume.original_name}
                      </strong>

                      <p>
                        {formatSize(resume.file_size)}
                        {' · Uploaded '}
                        {formatDate(resume.uploaded_at)}
                      </p>

                    </div>

                    {!!resume.is_primary && (
                      <span className="resume-primary-tag">
                        <ResumeIcon name="check" size={14} />
                        Primary
                      </span>
                    )}

                  </div>

                  {/* Document actions */}
                  <div className="resume-document-actions">

                    <button
                      className="resume-action"
                      type="button"
                      onClick={() => viewResume(resume)}
                    >
                      <ResumeIcon name="eye" />
                      View
                    </button>

                    <button
                      className="resume-action"
                      type="button"
                      onClick={() => downloadResume(resume)}
                    >
                      <ResumeIcon name="download" />
                      Download
                    </button>

                    {!resume.is_primary && (
                      <button
                        className="resume-action"
                        type="button"
                        onClick={() => makePrimary(resume.id)}
                      >
                        <ResumeIcon name="star" />
                        Make Primary
                      </button>
                    )}

                    <button
                      className="resume-action ai-action"
                      type="button"
                      onClick={() => requestFeedback(resume)}
                      disabled={feedback?.loading}
                    >
                      <ResumeIcon name="sparkles" />

                      {feedback?.loading &&
                        feedback.resumeId === resume.id
                        ? 'Analyzing...'
                        : 'Get AI Feedback'}
                    </button>

                    <button
                      className="resume-action delete-action"
                      type="button"
                      onClick={() => deleteResume(resume)}
                    >
                      <ResumeIcon name="trash" />
                      Delete
                    </button>

                  </div>

                  {/* Document preview */}
                  {preview?.resumeId === resume.id && (
                    <ResumePreview
                      state={preview}
                      name={resume.original_name}
                      onClose={() => setPreview(null)}
                    />
                  )}

                  {/* AI feedback */}
                  {feedback?.resumeId === resume.id && (
                    <ResumeFeedback
                      state={feedback}
                      onClose={() => setFeedback(null)}
                    />
                  )}

                </article>
              );
            })}

          </div>
        )}

      </section>

    </div>
  );
}

export default Resumes;
