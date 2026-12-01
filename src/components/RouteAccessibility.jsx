import { useLayoutEffect } from 'react';
import { useLocation } from 'react-router-dom';
export default function RouteAccessibility() {
  const { pathname, hash } = useLocation();
  useLayoutEffect(() => {
    if (!hash) window.scrollTo(0, 0);
  }, [pathname, hash]);
  return <a className="skip-link" href="#main-content" onClick={event => {
    const main = document.getElementById('main-content');
    if (main) {
      event.preventDefault();
      main.focus();
      main.scrollIntoView();
    }
  }}>Skip to content</a>;
}
