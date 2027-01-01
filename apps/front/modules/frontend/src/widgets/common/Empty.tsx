import type { ReactNode } from "react";

/** Placeholder for an empty list / missing record */
export const Empty = ({ children }: { children: ReactNode }) => <div className="empty">{children}</div>;

export default Empty;
