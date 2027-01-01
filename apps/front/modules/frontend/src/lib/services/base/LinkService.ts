import { inject } from "../../core/di";
import TYPES from "../../core/TYPES";
import LoggerService from "./LoggerService";
import RouterService from "./RouterService";
import ModalService from "./ModalService";

/** Every `/pick-<event>/:notificationId` pseudo-link of the markdown reports opens the notification details modal */
const NOTIFICATION_LINKS = [
    "/pick-risk/",
    "/pick-signal-opened/",
    "/pick-signal-closed/",
    "/pick-signal-scheduled/",
    "/pick-signal-cancelled/",
    "/pick-order-sync-open/",
    "/pick-order-sync-close/",
    "/pick-order-sync-check/",
    "/pick-activate-scheduled/",
    "/pick-average-buy-commit/",
    "/pick-dividend-commit/",
    "/pick-cancel-scheduled/",
    "/pick-close-pending/",
    "/pick-partial-loss-available/",
    "/pick-partial-loss-commit/",
    "/pick-partial-profit-available/",
    "/pick-partial-profit-commit/",
    "/pick-breakeven-available/",
    "/pick-breakeven-commit/",
    "/pick-trailing-stop/",
    "/pick-trailing-take/",
];

const matchPrefix = (href: string, prefix: string): string | null => {
    if (!href.startsWith(prefix)) {
        return null;
    }
    const rest = href.slice(prefix.length).split(/[?#]/)[0];
    return rest ? decodeURIComponent(rest) : null;
};

/**
 * Links inside markdown (reports, dump previews, status summary). The backend
 * emits pseudo-links that open a modal or a page instead of a URL; anything
 * else opens in a new tab.
 */
export class LinkService {
    private readonly loggerService = inject<LoggerService>(TYPES.loggerService);
    private readonly routerService = inject<RouterService>(TYPES.routerService);
    private readonly modalService = inject<ModalService>(TYPES.modalService);

    public openLink = (href: string) => {
        this.loggerService.log("linkService openLink", { href });
        let param: string | null;
        if ((param = matchPrefix(href, "/pick-dump-search/"))) {
            this.modalService.close();
            this.routerService.push(`/dump/${param}`);
            return;
        }
        if ((param = matchPrefix(href, "/pick-signal/"))) {
            this.modalService.pickSignal(param);
            return;
        }
        if ((param = matchPrefix(href, "/pick-dump-content/"))) {
            this.modalService.pickDumpContent(param);
            return;
        }
        for (const prefix of NOTIFICATION_LINKS) {
            if ((param = matchPrefix(href, prefix))) {
                this.modalService.pickNotification(param);
                return;
            }
        }
        window.open(href, "_blank", "noopener");
    };
}

export default LinkService;
