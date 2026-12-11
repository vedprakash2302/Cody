import type * as ServerConfig from "../config.ts";

type RelayConfig = Pick<
  ServerConfig.ServerConfig["Service"],
  "mode" | "desktopTelemetryControlFd" | "desktopControlRelay" | "desktopBootstrapToken"
>;

/** A WSL backend has no control fd, so its desktop app fetches update requests over HTTP. */
export const usesDesktopControlRelay = (config: RelayConfig) =>
  config.mode === "desktop" &&
  config.desktopTelemetryControlFd === undefined &&
  config.desktopControlRelay === true &&
  config.desktopBootstrapToken !== undefined;

/** Whether the desktop app that started this server can receive its update requests. */
export const hasDesktopControl = (config: RelayConfig) =>
  config.desktopTelemetryControlFd !== undefined || usesDesktopControlRelay(config);
