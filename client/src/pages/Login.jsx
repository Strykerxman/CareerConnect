import React, { useState } from "react";
import workspacePhoto from "../assets/sign-in-workspace.jpg";
import "./Login.css";
import Field from "../components/Field";
import { Link, useNavigate } from "react-router-dom";
import { login } from "../authApi";
import { saveSession } from "../auth";

function Login() {
  const navigate = useNavigate();
  const [serverError, setServerError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({
    email: "",
    password: "",
  });

  const [errors, setErrors] = useState({});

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

    if (!form.email.trim()) {
      newErrors.email = "Please enter your email address.";
    }

    if (!form.password) {
      newErrors.password = "Please enter your password.";
    }

    setErrors(newErrors);
    setServerError("");

    if (Object.keys(newErrors).length > 0) {
      return;
    }

    try {
      setSubmitting(true);

      const data = await login(form);

      saveSession(data.token, data.user);

      navigate("/profile", { replace: true });

    } catch (error) {
      setServerError(
        error.message || "Unable to sign in."
      );
    } finally {
      setSubmitting(false);
    }
  }


  return (
    <div className="signin-site">
      <a className="signin-skip" href="#signin-title">Skip to sign in</a>
      <header className="signin-header">
        <div className="signin-nav">
          <Link className="signin-brand" to="/login" aria-label="CareerConnect sign in">
            <span className="signin-mark" aria-hidden="true" />
            CareerConnect
          </Link>
          <nav aria-label="Public navigation">
            <a className="signin-guide-link" href="#account-guide">Account guide</a>
            <Link className="signin-join" to="/register">Join CareerConnect</Link>
          </nav>
        </div>
      </header>

      <main className="signin-main">
        <div className="signin-hero">
          <section className="signin-panel" aria-labelledby="signin-title">
            <h1 id="signin-title" tabIndex="-1">Sign in</h1>
            <p className="signin-intro">Enter the email and password for your account.</p>
            <form className="auth-form" onSubmit={handleSubmit}>
              {serverError && (
                <div className="banner error" role="alert">
                  {serverError}
                </div>
              )}

              <Field
                label="Email address"
                name="email"
                autoComplete="username"
                type="email"
                value={form.email}
                onChange={handleChange}
                error={errors.email}
                placeholder="name@example.com"
              />

              <Field
                label="Password"
                name="password"
                autoComplete="current-password"
                type="password"
                value={form.password}
                onChange={handleChange}
                error={errors.password}
                placeholder="Enter your password"
              />

              <button
                className="button primary auth-submit"
                type="submit"
                disabled={submitting}
              >
                {submitting ? "Signing in..." : "Sign in"}
              </button>
            </form>
            <p className="auth-footer">
              New to CareerConnect? <Link to="/register">Create an account</Link>
            </p>
          </section>

          <section className="signin-feature" aria-labelledby="signin-feature-title">
            <img src={workspacePhoto} alt="" fetchPriority="high" />
            <div className="signin-feature-copy">
              <h2 id="signin-feature-title">Job search and hiring in one place.</h2>
              <p>Track your applications or manage your open positions with CareerConnect.</p>
            </div>
          </section>
        </div>

        <section id="account-guide" className="signin-guide" aria-labelledby="guide-title">
          <h2 id="guide-title">Which account is right for you?</h2>
          <div className="signin-guide-grid">
            <article>
              <h3>For job seekers</h3>
              <p>Save jobs, apply with your résumé, and follow each application from submission to interview.</p>
            </article>
            <article>
              <h3>For recruiters</h3>
              <p>Publish openings, review candidates and their résumés, and schedule interviews with your shortlist.</p>
            </article>
          </div>
        </section>
      </main>
      <footer className="signin-site-footer">
        <span>CareerConnect</span>
        <a href="#signin-title">Back to sign in <span aria-hidden="true">↑</span></a>
      </footer>
    </div>
  );
}

export default Login;
