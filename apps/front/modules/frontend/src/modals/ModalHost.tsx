import { lazy, Suspense, useEffect, useState } from "react";

import ioc from "../lib";
import type { ModalEntry } from "../lib/services/base/ModalService";

const SignalDetailsModal = lazy(() => import("./SignalDetailsModal"));
const NotificationDetailsModal = lazy(() => import("./NotificationDetailsModal"));
const MarkdownReportModal = lazy(() => import("./MarkdownReportModal"));
const DumpContentModal = lazy(() => import("./DumpContentModal"));
const OpenPendingWizard = lazy(() => import("./wizards/OpenPendingWizard"));
const AverageBuyWizard = lazy(() => import("./wizards/AverageBuyWizard"));
const BreakevenWizard = lazy(() => import("./wizards/BreakevenWizard"));
const ClosePendingWizard = lazy(() => import("./wizards/ClosePendingWizard"));

const renderEntry = (entry: ModalEntry, depth: number) => {
    const onClose = ioc.modalService.close;
    const onBack = depth > 1 ? ioc.modalService.back : ioc.modalService.close;
    switch (entry.type) {
        case "signal":
            return <SignalDetailsModal key={entry.key} signalId={entry.signalId} onBack={onBack} onClose={onClose} />;
        case "notification":
            return (
                <NotificationDetailsModal
                    key={entry.key}
                    notificationId={entry.notificationId}
                    onBack={onBack}
                    onClose={onClose}
                />
            );
        case "report":
            return <MarkdownReportModal key={entry.key} context={entry.context} onBack={onBack} onClose={onClose} />;
        case "dump-content":
            return <DumpContentModal key={entry.key} path={entry.path} onBack={onBack} onClose={onClose} />;
        case "wizard-open":
            return <OpenPendingWizard key={entry.key} context={entry.context} onClose={onClose} />;
        case "wizard-average":
            return <AverageBuyWizard key={entry.key} context={entry.context} onClose={onClose} />;
        case "wizard-breakeven":
            return <BreakevenWizard key={entry.key} context={entry.context} onClose={onClose} />;
        case "wizard-close":
            return <ClosePendingWizard key={entry.key} context={entry.context} onClose={onClose} />;
        default:
            return null;
    }
};

/** Renders the top of the modal stack */
export const ModalHost = () => {
    const [stack, setStack] = useState<ModalEntry[]>(ioc.modalService.stack);

    useEffect(() => ioc.modalService.stackSubject.subscribe(setStack), []);

    const current = stack.length ? stack[stack.length - 1] : null;
    if (!current) {
        return null;
    }

    return <Suspense fallback={null}>{renderEntry(current, stack.length)}</Suspense>;
};

export default ModalHost;
