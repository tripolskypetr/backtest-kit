import micro from "micro";
import Router from "router";
import finalhandler from "finalhandler";
import serveHandler from "serve-handler";

import health from "../routes/health";
import file from "../routes/file";
import mock from "../routes/mock";
import view from "../routes/view";
import icon from "../routes/icon";
import dict from "../routes/dict";
import repl from "../routes/repl";
import markdown_mock from "../routes/markdown_mock";
import markdown_view from "../routes/markdown_view";
import explorer_mock from "../routes/explorer_mock";
import explorer_view from "../routes/explorer_view";
import global from "../routes/global";

import { getConfig } from "./params";

import getPublicPath from "../helpers/getPublicPath";

const router = Router({
  params: true,
});

router.all("/api/v1/health/*", (req, res) => {
  return health(req, res, finalhandler(req, res));
});

router.all("/api/v1/file/*", (req, res) => {
  return file(req, res, finalhandler(req, res));
});

router.all("/api/v1/mock/*", (req, res) => {
  return mock(req, res, finalhandler(req, res));
});

router.all("/api/v1/view/*", (req, res) => {
  return view(req, res, finalhandler(req, res));
});

router.all("/api/v1/markdown_mock/*", (req, res) => {
  return markdown_mock(req, res, finalhandler(req, res));
});

router.all("/api/v1/markdown_view/*", (req, res) => {
  return markdown_view(req, res, finalhandler(req, res));
});

router.all("/api/v1/explorer_mock/*", (req, res) => {
  return explorer_mock(req, res, finalhandler(req, res));
});

router.all("/api/v1/explorer_view/*", (req, res) => {
  return explorer_view(req, res, finalhandler(req, res));
});

router.all("/icon/*", (req, res) => {
  return icon(req, res, finalhandler(req, res));
});

router.all("/api/v1/dict/*", (req, res) => {
  return dict(req, res, finalhandler(req, res));
});

router.all("/api/v1/repl/*", (req, res) => {
  return repl(req, res, finalhandler(req, res));
});

router.all("/api/v1/global/*", (req, res) => {
  return global(req, res, finalhandler(req, res));
});

router.get("/*", (req, res) => {
  const { CC_ENABLE_MOCK, CC_WWWROOT_PATH } = getConfig();
  return serveHandler(req, res, {
    public: CC_ENABLE_MOCK
      ? CC_WWWROOT_PATH || "./build/modules/frontend/build"
      : CC_WWWROOT_PATH || getPublicPath(),
    // The frontend routes in the address bar (/price_chart/BTCUSDT/15m): a path
    // that is not a file on disk falls back to the app shell, files keep winning
    rewrites: [{ source: "**", destination: "/index.html" }],
  });
});

export default micro.serve(async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "*");
  res.setHeader("Access-Control-Allow-Credentials", "true");
  res.setHeader("Access-Control-Allow-Methods", "GET,PUT,POST,DELETE");

  return router(req, res, finalhandler(req, res));
});
