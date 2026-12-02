import React, { useState } from "react";

function Field({ label, name, type = "text", value, onChange, error, hint, placeholder, autoComplete }) {
  const [showPassword, setShowPassword] = useState(false);
  const isPassword = type === "password";
  const descriptions = [hint && `${name}-hint`, error && `${name}-error`].filter(Boolean);

  return (
    <div className="form-group">
      <label htmlFor={name}>{label}</label>
      <div className={isPassword ? "auth-password" : undefined}>
        <input
          id={name}
          name={name}
          type={isPassword && showPassword ? "text" : type}
          value={value}
          onChange={onChange}
          placeholder={placeholder}
          autoComplete={autoComplete}
          aria-required="true"
          aria-invalid={error ? true : undefined}
          aria-describedby={descriptions.join(" ") || undefined}
        />
        {isPassword && (
          <button
            type="button"
            className="auth-password-toggle"
            aria-label={showPassword ? "Hide password" : "Show password"}
            aria-controls={name}
            onClick={() => setShowPassword(visible => !visible)}
          >
            {showPassword ? "Hide" : "Show"}
          </button>
        )}
      </div>
      {hint && <span className="auth-hint" id={`${name}-hint`}>{hint}</span>}
      {error && <span className="field-error" id={`${name}-error`} role="alert">{error}</span>}
    </div>
  );
}

export default Field;
