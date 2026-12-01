import { Link } from "react-router-dom";
import "./Footer.css";

function Footer() {
  return (
    <footer className="footer">
      <div className="footer-bottom">
        <img className="footer-brand" src="/images/logo_bubble_green.webp" alt="Yard Sailor" />
        <nav className="footer-links" aria-label="Footer navigation">
          <Link to="/">Home</Link>
          <Link to="/shop">Shop</Link>
          <Link to="/contact">Contact us</Link>
          <Link to="/privacy">Privacy policy</Link>
          <Link to="/accessibility">Accessibility</Link>
        </nav>
      </div>

      <div className="footer-copyright">
        © 2026 Yard Sailor. All rights reserved.
      </div>
    </footer>
  );
}

export default Footer;
