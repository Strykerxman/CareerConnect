import React, { useEffect, useRef, useState } from 'react';
import ResumeFeedback from '../components/ResumeFeedback';
import ResumePreview from '../components/ResumePreview';
import { request } from '../apiClient';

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


  // Load the user's uploaded resumes.
  async function loadResumes(signal) {
    try {
      setLoading(true);

      const data = await request('/api/resume', {
        signal,
        errorMessage: 'Unable to load resumes.'
      });

      if (signal?.aborted) return false;

      setResumes(data?.resumes || []);
      return true;

    } catch (error) {
      if (!signal?.aborted) {
        setBanner({
          type: 'error',
          message: error.message
        });
      }

      return false;

    } finally {
      if (!signal?.aborted) {
        setLoading(false);
      }
    }
  }

  useEffect(() => {
    const controller = new AbortController();

    loadResumes(controller.signal);

    return () => controller.abort();
  }, []);

  // Free PDF preview memory when closed or replaced.
  useEffect(() => () => {
    if (preview?.pdfUrl) {
      window.URL.revokeObjectURL(preview.pdfUrl);
    }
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

  // Upload a PDF or DOCX resume.
  async function uploadResume() {
    if (!selectedFile) {
      setBanner({
        type: 'error',
        message: 'Please select a resume first.'
      });

      return;
    }

    const formData = new FormData();
    formData.append('resume', selectedFile);

    try {
      setUploading(true);
      setBanner(null);

      await request('/api/resume', {
        method: 'POST',
        body: formData,
        errorMessage: 'Resume upload failed.'
      });

      setSelectedFile(null);

      if (fileInput.current) {
        fileInput.current.value = '';
      }

      if (await loadResumes()) {
        setBanner({
          type: 'success',
          message: 'Resume uploaded successfully.'
        });
      }

    } catch (error) {
      setBanner({
        type: 'error',
        message: error.message
      });

    } finally {
      setUploading(false);
    }
  }

  // Change the primary resume.
  async function makePrimary(id) {
    setBanner(null);

    try {
      await request(`/api/resume/${id}/primary`, {
        method: 'PUT',
        errorMessage: 'Unable to change primary resume.'
      });

      if (await loadResumes()) {
        setBanner({
          type: 'success',
          message: 'Primary resume updated.'
        });
      }

    } catch (error) {
      setBanner({
        type: 'error',
        message: error.message
      });
    }
  }

  // Delete an uploaded resume.
  async function deleteResume(resume) {
    if (
      !window.confirm(
        `Are you sure you want to delete "${resume.original_name}"?`
      )
    ) {
      return;
    }

    setBanner(null);

    try {
      await request(`/api/resume/${resume.id}`, {
        method: 'DELETE',
        errorMessage: 'Unable to delete resume.'
      });

      setPreview(previous =>
        previous?.resumeId === resume.id
          ? null
          : previous
      );

      setFeedback(previous =>
        previous?.resumeId === resume.id
          ? null
          : previous
      );

      if (await loadResumes()) {
        setBanner({
          type: 'success',
          message: 'Resume deleted.'
        });
      }

    } catch (error) {
      setBanner({
        type: 'error',
        message: error.message
      });
    }
  }

  // Download the original resume document.
  async function downloadResume(resume) {
    try {
      const response = await request(
        `/api/resume/${resume.id}/download`,
        {
          responseType: 'response',
          errorMessage: 'Unable to download resume.'
        }
      );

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
      setBanner({
        type: 'error',
        message: error.message
      });
    }
  }

  // US-05 / Task 05-01 - Preview a resume.
  async function viewResume(resume) {
    setPreview({
      resumeId: resume.id,
      loading: true
    });

    try {
      const response = await request(
        `/api/resume/${resume.id}/view`,
        {
          responseType: 'response',
          errorMessage: 'Unable to display this resume.'
        }
      );

      if (
        response.headers
          .get('Content-Type')
          ?.includes('application/pdf')
      ) {
        const blob = await response.blob();

        setPreview({
          resumeId: resume.id,
          pdfUrl: window.URL.createObjectURL(blob)
        });

      } else {
        setPreview({
          resumeId: resume.id,
          html: await response.text()
        });
      }

    } catch (error) {
      setPreview({
        resumeId: resume.id,
        error: error.status === 0
          ? 'Unable to reach the server. Please try again.'
          : error.message
      });
    }
  }

  // US-15 / Task 15.3 - Request AI resume feedback.
  async function requestFeedback(resume) {
    setFeedback({
      resumeId: resume.id,
      loading: true
    });

    try {
      const data = await request(
        `/api/resume/${resume.id}/feedback`,
        {
          method: 'POST',
          errorMessage: 'Unable to analyze this resume.'
        }
      );

      if (!data?.feedback) {
        throw new Error('Invalid resume feedback response.');
      }

      setFeedback({
        resumeId: resume.id,
        feedback: data.feedback
      });

    } catch (error) {
      setFeedback({
        resumeId: resume.id,
        error: error.status === 0
          ? 'Unable to reach the server. Please try again.'
          : error.message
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
