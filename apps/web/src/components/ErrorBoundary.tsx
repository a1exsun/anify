import { Component, type ReactNode } from "react";

import { reportError } from "@/lib/observability/reports";

interface Props {
  children: ReactNode;
  fallback: (error: unknown) => ReactNode;
}

/** Shows the fallback in place of children that throw. */
export class ErrorBoundary extends Component<Props, { failed?: { error: unknown } }> {
  state: { failed?: { error: unknown } } = {};

  static getDerivedStateFromError(error: unknown) {
    return { failed: { error } };
  }

  componentDidCatch(error: unknown) {
    reportError(error);
  }

  render() {
    return this.state.failed ? this.props.fallback(this.state.failed.error) : this.props.children;
  }
}
