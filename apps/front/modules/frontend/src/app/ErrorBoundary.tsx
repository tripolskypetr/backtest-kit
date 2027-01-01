import { Component, type ErrorInfo, type ReactNode } from "react";

import ioc from "../lib";

interface IErrorBoundaryProps {
    children: ReactNode;
}

interface IErrorBoundaryState {
    failed: boolean;
}

/** Render errors go to ErrorService (error page) like every other unhandled error */
export class ErrorBoundary extends Component<IErrorBoundaryProps, IErrorBoundaryState> {
    state: IErrorBoundaryState = { failed: false };

    static getDerivedStateFromError(): IErrorBoundaryState {
        return { failed: true };
    }

    componentDidCatch(error: Error, info: ErrorInfo) {
        console.error(info.componentStack);
        ioc.errorService.handleGlobalError(error);
        // The error page renders through the router; the boundary resets once it is shown
        queueMicrotask(() => this.setState({ failed: false }));
    }

    render() {
        if (this.state.failed) {
            return null;
        }
        return this.props.children;
    }
}

export default ErrorBoundary;
