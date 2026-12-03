import React from 'react';
function SaveJobButton({ saved, pending, onToggle }) {
  return (
    <button
      type="button"
      className={`button save-job-button ${saved ? 'primary' : 'secondary'}`}
      aria-pressed={saved}
      disabled={pending}
      onClick={onToggle}
    >
      <svg
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill={saved ? 'currentColor' : 'none'}
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M6 3.75h12v17l-6-4-6 4z" />
      </svg>
      <span>{saved ? 'Saved' : 'Save'}</span>
    </button>
  );
}

export default SaveJobButton;
