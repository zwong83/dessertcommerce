import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";

const httpsPort = 8443;

export function phoneOrigin(status: { BackendState?: string; Self?: { DNSName?: string } }) {
  const host = status.Self?.DNSName?.replace(/\.$/, "");
  if (status.BackendState !== "Running" || !host || !/^[a-z0-9-]+\.[a-z0-9-]+\.ts\.net$/.test(host)) {
    throw new Error("Connect Tailscale on this PC and enable MagicDNS before starting the phone app.");
  }
  return `https://${host}:${httpsPort}`;
}

export function privatePhone() {
  const windowsCli = join(process.env.ProgramFiles ?? "C:\\Program Files", "Tailscale", "tailscale.exe");
  const cli = process.platform === "win32" && existsSync(windowsCli) ? windowsCli : "tailscale";
  let status;
  try {
    status = JSON.parse(execFileSync(cli, ["status", "--json"], {
      encoding: "utf8", timeout: 10_000, windowsHide: true, stdio: ["ignore", "pipe", "pipe"],
    }));
  } catch {
    throw new Error("Install and sign in to Tailscale on this PC and your phone. See README.md.");
  }
  return {
    cli, origin: phoneOrigin(status),
    // Foreground Serve removes this mapping when the launcher stops.
    args: (port: number) => ["serve", "--https=" + httpsPort, "http://127.0.0.1:" + port],
  };
}
