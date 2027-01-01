import { useEffect, useState } from "react";

import ioc from "../lib";
import type { IAlert } from "../lib/services/base/AlertService";

/** Bottom-centre toast for short confirmations (Copied, Downloaded) */
export const AlertToast = () => {
    const [alert, setAlert] = useState<IAlert | null>(null);

    useEffect(() => ioc.alertService.alertSubject.subscribe(setAlert), []);

    if (!alert) {
        return null;
    }

    return (
        <div
            key={alert.key}
            role="status"
            style={{
                position: "fixed",
                left: "50%",
                bottom: 24,
                transform: "translateX(-50%)",
                zIndex: 1000,
                background: "var(--raised)",
                border: "1px solid var(--border-3)",
                color: "var(--text)",
                borderRadius: 8,
                padding: "10px 16px",
                fontSize: 13,
                fontWeight: 500,
                boxShadow: "0 12px 40px rgba(0, 0, 0, 0.5)",
                maxWidth: "calc(100vw - 32px)",
            }}
        >
            {alert.message}
        </div>
    );
};

export default AlertToast;
