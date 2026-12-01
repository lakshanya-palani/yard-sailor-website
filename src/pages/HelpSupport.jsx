import { Link, useLocation, useNavigate } from "react-router-dom";
import { PageShell } from "../components/layout/PageShell";
import { PageHeader } from "../components/layout/PageHeader";
import { CardGrid } from "../components/layout/CardGrid";
import { Button } from "../components/ui/Button";
import { useAuth } from "../context/useAuth";
import { safeRedirect } from "../lib/redirect";
import "./AccountPages.css";

function HelpSupport() {
  const { state } = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const previousPage = safeRedirect(state?.supportFrom, "");
  const canGoBack = previousPage && previousPage !== "/help";

  return (
    <PageShell width="narrow">
      <PageHeader
        title="Help & Support"
        onBack={canGoBack ? () => navigate(-1) : undefined}
        backTo={canGoBack ? undefined : user ? "/settings" : "/"}
        backLabel={canGoBack ? "Back" : user ? "Back to account" : "Back to home"}
      />
      <CardGrid columns={1}>
        <section className="account-card">
          <h2 className="account-card__title">Contact support</h2>
          <p className="account-card__text">Get help with your account, a listing, or a problem with the site.</p>
          <Button to="/contact" state={{ fromHelp: true }} className="account-card__action">Contact us</Button>
        </section>
        <section className="account-card help-questions">
          <h2 className="account-card__title">Common questions</h2>
          <details>
            <summary>How do I contact a seller?</summary>
            <p>Open an item in the <Link to="/shop">shop</Link> and choose Message Seller.</p>
          </details>
          <details>
            <summary>Where can I manage my listings?</summary>
            <p>Open <Link to="/my-postings">My listings</Link> for individual items or <Link to="/my-yard-sales">My yard sales</Link> for events.</p>
          </details>
          <details>
            <summary>How do I report a listing?</summary>
            <p>Open the listing and use its report button. For a problem with the site itself, contact support.</p>
          </details>
        </section>
      </CardGrid>
    </PageShell>
  );
}

export default HelpSupport;
