import React from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import Login from "../pages/Login";
import Register from "../pages/Register";

function openPage(path) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/profile" element={<h1>Profile</h1>} />
      </Routes>
    </MemoryRouter>
  );
  return userEvent.setup();
}

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

it("links both forms and toggles password visibility without submitting", async () => {
  const fetchSpy = vi.spyOn(globalThis, "fetch");
  const user = openPage("/login");
  const password = screen.getByLabelText("Password");
  await user.type(password, "Example123");
  await user.click(screen.getByRole("button", { name: "Show password" }));
  expect(password).toHaveAttribute("type", "text");
  expect(password).toHaveValue("Example123");
  await user.click(screen.getByRole("button", { name: "Hide password" }));
  expect(password).toHaveAttribute("type", "password");
  expect(fetchSpy).not.toHaveBeenCalled();
  await user.click(screen.getByRole("link", { name: "Create an account" }));
  expect(screen.getByRole("heading", { name: "Create your account" })).toBeVisible();
  await user.click(screen.getByRole("link", { name: "Sign in" }));
  expect(screen.getByRole("heading", { name: "Sign in" })).toBeVisible();
});

it.each([
  { path: "/login", role: "job_seeker" },
  { path: "/register", role: "job_seeker" },
  { path: "/register", role: "recruiter" },
])("submits $path and opens the profile for $role", async ({ path, role }) => {
  const email = "alex@example.com";
  const password = "Example123";
  const account = { id: 1, fullName: "Alex Morgan", email, role };
  const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue({
    ok: true, json: async () => ({ token: "test-token", user: account }),
  });
  const user = openPage(path);
  const body = { email, password };
  if (path === "/register") {
    await user.type(screen.getByLabelText("Full name"), account.fullName);
    expect(screen.getByRole("radio", { name: /Job seeker/ })).toBeChecked();
    if (role === "recruiter") await user.click(screen.getByRole("radio", { name: /Recruiter/ }));
    Object.assign(body, { fullName: account.fullName, role });
  }
  await user.type(screen.getByLabelText("Email address"), email);
  await user.type(screen.getByLabelText("Password"), password);
  await user.click(screen.getByRole("button", { name: path === "/login" ? "Sign in" : "Create account" }));
  expect(await screen.findByRole("heading", { name: "Profile" })).toBeVisible();
  const [url, options] = fetchSpy.mock.calls[0];
  expect(new URL(url).pathname).toBe(`/api/auth${path}`);
  expect(options.method).toBe("POST");
  expect(JSON.parse(options.body)).toEqual(body);
  expect(localStorage.getItem("token")).toBe("test-token");
  expect(JSON.parse(localStorage.getItem("user"))).toEqual(account);
});

it("associates registration validation and password guidance with the inputs", async () => {
  const fetchSpy = vi.spyOn(globalThis, "fetch");
  const user = openPage("/register");
  await user.click(screen.getByRole("button", { name: "Create account" }));
  expect(fetchSpy).not.toHaveBeenCalled();
  expect(screen.getByLabelText("Full name")).toHaveAccessibleDescription("Please enter your full name.");
  const password = screen.getByLabelText("Password");
  expect(password).toHaveAttribute("aria-invalid", "true");
  expect(password).toHaveAccessibleDescription(/letter and a number.*Password must be at least 8 characters/);
});

it("shows a rejected login and lets the user retry", async () => {
  vi.spyOn(globalThis, "fetch").mockResolvedValue({
    ok: false, json: async () => ({ error: "Email or password is incorrect." }),
  });
  const user = openPage("/login");
  await user.type(screen.getByLabelText("Email address"), "alex@example.com");
  await user.type(screen.getByLabelText("Password"), "incorrect");
  await user.click(screen.getByRole("button", { name: "Sign in" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Email or password is incorrect.");
  expect(screen.getByRole("button", { name: "Sign in" })).toBeEnabled();
  expect(localStorage.getItem("token")).toBeNull();
});
