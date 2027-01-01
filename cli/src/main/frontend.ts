import { getArgs } from "../helpers/getArgs";
import { singleshot } from "functools-kit";
import cli from "../lib";
import notifyShutdown from "../utils/notifyShutdown";
import getEntry from "../helpers/getEntry";
import notifyKill from "../utils/notifyKill";

const BEFORE_EXIT_FN = singleshot(async () => {
  process.off("SIGINT", BEFORE_EXIT_FN);
  notifyShutdown();
  notifyKill();
  // each dashboard service knows whether it was started; disable() is a no-op otherwise
  cli.frontendModernProviderService.disable();
  cli.frontendClassicProviderService.disable();
});

export const listenGracefulShutdown = singleshot(() => {
  process.on("SIGINT", BEFORE_EXIT_FN);
})

export const main = async () => {
  if (!getEntry(import.meta.url)) {
    return;
  }
  const { values } = getArgs();
  // --ui is the modern dashboard, --uiClassic and --pine the classic one
  if (!values.ui && !values.uiClassic && !values.pine) {
    return;
  }
  listenGracefulShutdown();
};

main();
