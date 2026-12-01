import { Component } from "react";
import { useLocation } from "react-router-dom";
import { PageShell } from "./layout/PageShell";
import { StatusMessage } from "./ui/StatusMessage";

class PageBoundary extends Component {
  state = { pathname: this.props.pathname, failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  static getDerivedStateFromProps({ pathname }, state) {
    return pathname === state.pathname ? null : { pathname, failed: false };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <PageShell width="narrow">
        <StatusMessage
          kind="error"
          titleAs="h1"
          title="This page couldn’t load."
          onRetry={() => window.location.reload()}
          retryLabel="Reload page"
        />
      </PageShell>
    );
  }
}

export default function RouteErrorBoundary({ children }) {
  const { pathname } = useLocation();
  return <PageBoundary pathname={pathname}>{children}</PageBoundary>;
}
