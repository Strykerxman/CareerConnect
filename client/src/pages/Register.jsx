import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import AuthLayout from "../components/AuthLayout";
import Field from "../components/Field";
import { register } from "../authApi";
import { saveSession } from "../auth";

function Register() {
  const navigate = useNavigate();
  const [form, setForm] = useState({
    name: "",
    email: "",
    password: "",
    role: "job_seeker",
  });

  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  function handleChange(event) {
    const { name, value } = event.target;

    setForm((prev) => ({
      ...prev,
      [name]: value,
    }));
  }


  async function handleSubmit(event) {
    event.preventDefault();

    const newErrors = {};

    if (!form.name.trim()) {
      newErrors.name = "Please enter your full name.";
    }

    if (!form.email.trim()) {
      newErrors.email = "Please enter your email address.";
    }

    if (form.password.length < 8) {
      newErrors.password =
        "Password must be at least 8 characters.";
    }

    setErrors(newErrors);
    setServerError("");

    if (Object.keys(newErrors).length > 0) {
      return;
    }

    try {
      setSubmitting(true);

      const data = await register({
        fullName: form.name,
        email: form.email,
        password: form.password,
        role: form.role
      });

      saveSession(data.token, data.user);

      navigate("/profile", { replace: true });

    } catch (error) {
      if (error.fieldErrors) {
        setErrors({
          ...error.fieldErrors,
          name: error.fieldErrors.fullName
        });
      } else {
        setServerError(
          error.message || "Unable to create your account."
        );
      }
    } finally {
      setSubmitting(false);
    }
  }


  return (
    <AuthLayout
      title="Create your account"
      footer={<>Already have an account? <Link to="/login">Sign in</Link></>}
    >
      <form className="auth-form" onSubmit={handleSubmit}>
        {serverError && (
          <div className="banner error" role="alert">
            {serverError}
          </div>
        )}

        <Field
          label="Full name"
          name="name"
          autoComplete="name"
          value={form.name}
          onChange={handleChange}
          error={errors.name}
          placeholder="Enter your full name"
        />

        <Field
          label="Email address"
          name="email"
          autoComplete="email"
          type="email"
          value={form.email}
          onChange={handleChange}
          error={errors.email}
          placeholder="name@example.com"
        />

        <Field
          label="Password"
          name="password"
          autoComplete="new-password"
          type="password"
          value={form.password}
          onChange={handleChange}
          error={errors.password}
          hint="Use at least 8 characters, including a letter and a number."
        />

        <fieldset className="auth-role-section" aria-describedby={errors.role ? "role-error" : undefined}>
          <legend>Account type</legend>

          <div className="role-options">
            <label className="role-option">
              <input
                type="radio"
                name="role"
                value="job_seeker"
                checked={form.role === "job_seeker"}
                onChange={handleChange}
              />

              <span className="role-option-content">
                <strong>Job seeker</strong>
                <span>Find jobs and manage applications</span>
              </span>
            </label>

            <label className="role-option">
              <input
                type="radio"
                name="role"
                value="recruiter"
                checked={form.role === "recruiter"}
                onChange={handleChange}
              />

              <span className="role-option-content">
                <strong>Recruiter</strong>
                <span>Post jobs and manage candidates</span>
              </span>
            </label>
          </div>
          {errors.role && <span id="role-error" className="field-error" role="alert">{errors.role}</span>}
        </fieldset>

        <button
          className="button primary auth-submit"
          type="submit"
          disabled={submitting}
        >
          {submitting ? "Creating account..." : "Create account"}
        </button>
      </form>
    </AuthLayout>
  );
}

export default Register;
