import React from "react";
export default function AuthLayout({ title, children, footer }) {
  return (
    <main className="auth-page">
      <section className="auth-card" aria-labelledby="auth-title">
        <header className="auth-header">
          <span className="auth-brand">CareerConnect</span>
          <h1 id="auth-title">{title}</h1>
        </header>
        <div className="auth-body">
          {children}
          <p className="auth-footer">{footer}</p>
        </div>
      </section>
    </main>
  );
}
