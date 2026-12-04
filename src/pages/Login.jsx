import { Mail } from "lucide-react";
import SocialLogin from "../components/SocialLogin";
import { PasswordInput } from "../components/PasswordInput";
import { AuthCard } from "../components/layout/AuthCard";
import { Field } from "../components/ui/Field";
import { TextInput } from "../components/ui/TextInput";
import { Button } from "../components/ui/Button";
import { FormAlert } from "../components/ui/FormAlert";
import { profileDestination, returnPath } from "../lib/authFlow";
import { useLayoutEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { supabase } from "../lib/supabase";
import "./Login.css";

function Login({ requestedPath }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const location = useLocation();
  // Notice handed over from Register; any error message below replaces it.
  const notice = location.state?.notice || "";
  const [feedback, setFeedback] = useState("");
  const [socialBusy, setSocialBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [profileRetry, setProfileRetry] = useState(null);
  const busy = useRef(false);
  const mounted = useRef(false);
  const profileRecovery = useRef(null);

  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const destination = returnPath(requestedPath || searchParams.get("redirect"));
  const path = destination.split(/[?#]/)[0];
  const heading = path === "/post-sale" ? "Sign in to post an item" : path === "/post-yard-sale" ? "Sign in to post a yard sale" : path === "/cart" || path === "/checkout" ? "Sign in to view your cart" : path === "/messages" ? "Sign in to view messages" : path === "/saved" || destination.includes("save=1") ? "Sign in to save items" : path === "/orders" ? "Sign in to view your orders" : path === "/profile" || path === "/profile/setup" ? "Sign in to view your profile" : path === "/my-postings" ? "Sign in to manage your items" : path === "/my-yard-sales" ? "Sign in to manage your yard sales" : path === "/settings" ? "Sign in to view your settings" : "Sign in";

  useLayoutEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useLayoutEffect(() => {
    if (profileRetry) profileRecovery.current?.querySelector("button")?.focus();
  }, [profileRetry]);

  async function finishSignIn(account) {
    try {
      const next = await profileDestination(supabase, account.id, account.destination);
      if (mounted.current) navigate(next, { replace: true });
    } catch {
      if (mounted.current) setProfileRetry(account);
    }
  }

  async function retryProfile() {
    if (busy.current || !profileRetry) return;
    busy.current = true;
    setLoading(true);
    try {
      const { data, error } = await supabase.auth.getSession();
      if (!mounted.current) return;
      if (error || data?.session?.user?.id !== profileRetry.id) {
        setProfileRetry(null);
        setFeedback("Sign in again to finish loading your profile.");
        return;
      }
      await finishSignIn(profileRetry);
    } catch {
      // Keep the profile check available if the session request failed transiently.
    } finally {
      busy.current = false;
      if (mounted.current) setLoading(false);
    }
  }

  async function handleLogin(event) {
    event.preventDefault();

    if (busy.current || socialBusy) return;

    const formData = new FormData(event.currentTarget);
    const submittedEmail = String(formData.get("email") || "").trim();
    const submittedPassword = String(formData.get("password") || "");

    if (!submittedEmail || !submittedPassword) {
      setFeedback("Please enter your email and password.");
      return;
    }
    busy.current = true;
    setFeedback("");
    setLoading(true);

    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: submittedEmail,
        password: submittedPassword,
      });

      if (!mounted.current) return;
      if (error || !data?.user) {
        setFeedback("Unable to sign in. Check your email and password and try again.");
        return;
      }
      setPassword("");
      await finishSignIn({ id: data.user.id, destination });
    } catch {
      if (mounted.current) setFeedback("Unable to sign in. Please try again.");
    } finally {
      busy.current = false;
      if (mounted.current) setLoading(false);
    }
  }

  if (profileRetry) {
    return (
      <AuthCard title="Finish signing in">
        <div ref={profileRecovery}>
          <FormAlert onRetry={retryProfile} retryLabel={loading ? "Checking profile…" : "Retry profile check"}>
            You’re signed in. We couldn’t load your profile.
          </FormAlert>
        </div>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      title={heading}
      footer={(
        <div className="auth-footer">
          <p>
            Don&apos;t have an account?{" "}
            <Link to={`/register?redirect=${encodeURIComponent(destination)}`}>
              Create an account
            </Link>
          </p>
          <a href="/privacy" className="auth-footer__legal">Privacy policy</a>
        </div>
      )}
    >
      {feedback ? (
        <FormAlert>{feedback}</FormAlert>
      ) : notice ? (
        <FormAlert tone="success">{notice}</FormAlert>
      ) : null}

      <form className="auth-form" onSubmit={handleLogin}>
        <Field label="Email">
          <TextInput
            type="email"
            name="email"
            autoComplete="email"
            leadingIcon={<Mail size={20} />}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </Field>

        <Field label="Password">
          <PasswordInput
            name="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </Field>

        <a href="/contact" className="auth-help-link">
          Need help signing in?
        </a>

        <Button
          type="submit"
          block
          loading={loading}
          disabled={socialBusy}
        >
          {loading ? "Signing in…" : "Sign in"}
        </Button>
      </form>

      <div className="auth-divider"><span>Or</span></div>

      <SocialLogin redirect={destination} disabled={loading} onBusy={setSocialBusy} />
    </AuthCard>
  );
}

export default Login;
