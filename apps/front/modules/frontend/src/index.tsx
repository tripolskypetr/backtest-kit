import "@mantine/core/styles.css";
import "./theme/tokens.css";
import "./theme/global.css";
import "./theme/mantine.css";

import "./config/dayjs";

import { createRoot } from "react-dom/client";

import ioc from "./lib";
import { router } from "./router";
import { Root } from "./app/Root";

// No component lives in this module, so a hot update of a service never
// re-runs it: the update falls through to a full reload instead of a second createRoot
ioc.routerService.attach(router);

createRoot(document.getElementById("root")!).render(<Root />);
