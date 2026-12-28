"use client";

import { useEffect, useState, type FormEvent } from "react";
import { getProviders, signIn } from "next-auth/react";
import { ArrowRight, LoaderCircle, LogIn, UserPlus } from "lucide-react";
import TiltCard from "../components/TiltCard";
import { normalizeEmail, registrationError } from "../lib/account";
import { Navbar } from "./navbar";

export function AuthForm({ register = false }: { register?: boolean }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [google, setGoogle] = useState(false);
  const [redirectTo, setRedirectTo] = useState("/dashboard");
  useEffect(() => {
    void getProviders().then(providers => setGoogle(!!providers?.google)).catch(() => setGoogle(false));
    const query = new URLSearchParams(window.location.search);
    // Only the two local destinations used by the app are supported.
    if (query.get("callbackUrl") === "/history") setRedirectTo("/history");
    if (query.has("error"))
      setError("Sign-in failed. Please try again or use another method.");
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const data = Object.fromEntries(new FormData(event.currentTarget));
    const email = normalizeEmail(data.email);
    const issue = register ? registrationError(data) : !email || !data.password ? "Enter your email and password." : "";
    if (issue) return setError(issue);
    setError("");
    setBusy(true);
    try {
      if (register) {
        const response = await fetch("/api/register", {
          method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data)
        });
        if (!response.ok) {
          const result = await response.json().catch(() => null);
          if (result?.reason === "email_already_registered") return setError("This email is already registered. Please sign in.");
          if (result?.reason === "missing_auth_secret") return setError("Authentication is not configured. Contact the site administrator.");
          if (result?.reason === "db_connection_failed") return setError("Account storage is unavailable. Check the database connection and permissions.");
          return setError(result?.error || "Registration failed.");
        }
      }
      const result = await signIn("credentials", { email, password: data.password, redirect: false, redirectTo });
      if (!result?.ok || result.error) return setError(register ? "Account created. Please sign in." :
        result?.error === "CredentialsSignin" ? "Incorrect email or password." : "Could not sign in. Please retry.");
      window.location.assign(redirectTo);
    } catch {
      setError("Could not reach the sign-in service. Please retry.");
    } finally {
      setBusy(false);
    }
  }

  const Icon = register ? UserPlus : LogIn;
  return <><Navbar returnToHistory={redirectTo === "/history"}/><main className="authPage frame">
    <TiltCard className="card authCard" maxTilt={1.5}>
      <span className="metricIcon accent"><Icon size={21}/></span>
      <h1>{register ? "Create an account" : "Sign in to Preflight"}</h1>
      <p className="muted">{register ? "Save scan summaries and track readiness over time." : "Access your scan history and save new reports."}</p>
      <form method="post" onSubmit={submit} noValidate onChange={() => setError("")}>
        {register && <label>Name<input name="name" autoComplete="name" maxLength={64} required/></label>}
        <label>Email<input type="email" name="email" autoComplete="email" maxLength={254} required/></label>
        <label>Password<input type="password" name="password" autoComplete={register ? "new-password" : "current-password"}
          placeholder={register ? "At least 8 characters" : undefined} required/></label>
        {register && <label>Confirm Password<input type="password" name="confirmPassword" autoComplete="new-password" required/></label>}
        {error && <p role="alert" data-tone="fail">{error}</p>}
        <button disabled={busy} className="action primary">{register ? "Register" : "Sign In"}
          {busy ? <LoaderCircle size={16} className="animate-spin"/> : <ArrowRight size={16}/>}</button>
      </form>
      {google && <button className="action w-full mt-3" disabled={busy} onClick={() => {
        setBusy(true);
        void signIn("google", { redirectTo }).catch(() => {
          setBusy(false);
          setError("Google sign-in is unavailable. Please try again.");
        });
      }}>Continue with Google</button>}
      <p className="text-center mt-5 muted">{register ? "Already registered? " : "New to Preflight? "}
        <a className="accent font-semibold hover:underline"
          href={(register ? "/login" : "/register") + (redirectTo === "/history" ? "?callbackUrl=/history" : "")}>
          {register ? "Sign In" : "Register"}
        </a>
      </p>
    </TiltCard>
  </main></>;
}
