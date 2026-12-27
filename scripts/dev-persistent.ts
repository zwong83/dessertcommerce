import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { fileURLToPath } from "node:url";
import { pythonInterpreter, startPython, syncPythonDependencies, waitForExit } from "./python-runtime";
import { initializeRun, observeChild } from "./logging-runtime";
import { privatePhone } from "./private-phone";
const logger = initializeRun();
logger.log("INFO", "service.started", { operation: "persistent.start" });

function localDatabaseUrl(value: string | undefined, role: string) {
  const url = new URL(value ?? "");
  if (url.protocol !== "postgresql:" || url.hostname !== "127.0.0.1" || url.username !== role
      || url.pathname !== "/sweetcommerce_local" || url.search || url.hash) {
    throw new Error("Expected the local SweetCommerce database and its dedicated role.");
  }
  return url.toString();
}

function freeLoopbackPort() {
  return new Promise<number>((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      server.close(error => {
        if (error || !address || typeof address === "string") {
          reject(error ?? new Error("Could not choose a port for the local API."));
        } else {
          resolve(address.port);
        }
      });
    });
  });
}

async function main() {
  const phone = process.argv.includes("--phone") ? privatePhone() : undefined;
  const {
    SWEETCOMMERCE_MIGRATION_DATABASE_URL: migrationDsn,
    DATABASE_URL: apiDsn,
    SWEETCOMMERCE_WORKER_DATABASE_URL: workerDsn,
    SWEETCOMMERCE_IDENTITY_KEY: identityKey,
    SWEETCOMMERCE_SYNTHETIC_OTP: code,
    ...environment
  } = process.env;
  if (!phone && (!code || !/^\d{6}$/.test(code))) throw new Error("Set SWEETCOMMERCE_SYNTHETIC_OTP to a six-digit value for this local development session.");
  if (!identityKey || !/^[A-Za-z0-9_-]{43}$/.test(identityKey)) {
    throw new Error("A stable local identity key is required.");
  }

  const next = fileURLToPath(new URL("../node_modules/next/dist/bin/next", import.meta.url));
  const localPort = Number(process.env.SWEETCOMMERCE_LOCAL_PORT ?? 3000);
  if (!Number.isInteger(localPort) || localPort < 1024 || localPort > 65535) throw new Error("Invalid local port.");
  const migrationUrl = localDatabaseUrl(migrationDsn, "sweetcommerce_migration");
  const apiUrl = localDatabaseUrl(apiDsn, "sweetcommerce_api");
  const workerUrl = localDatabaseUrl(workerDsn, "sweetcommerce_worker");
  if (phone) {
    const build = observeChild(logger, spawn(process.execPath, [next, "build", "frontend"], {
      env: { ...environment, NEXT_TELEMETRY_DISABLED: "1" }, stdio: "inherit",
    }), "web.build");
    if (await waitForExit(build)) throw new Error("Could not build the phone app.");
  }
  await syncPythonDependencies();
  if (process.platform === "win32" && ["", "5432"].includes(new URL(migrationUrl).port)) {
    const postgres = observeChild(logger, spawn(pythonInterpreter(), [
      "-B", fileURLToPath(new URL("./setup-local-postgres.py", import.meta.url)), "--start-only",
    ], { env: environment, stdio: "inherit" }), "postgres.start");
    if (await waitForExit(postgres)) throw new Error("Cannot start local PostgreSQL.");
  }
  const migration = observeChild(logger, startPython("sweetcommerce.migrate", [], {
    ...environment, SWEETCOMMERCE_MIGRATION_DATABASE_URL: migrationUrl,
  }), "migration.run");
  if (await waitForExit(migration)) throw new Error("Cannot migrate the local database.");

  const port = phone ? await freeLoopbackPort() : localPort;
  let apiPort = await freeLoopbackPort();
  while (apiPort === port) apiPort = await freeLoopbackPort();
  const origin = phone?.origin ?? "http://127.0.0.1:" + port;
  const api = observeChild(logger, startPython("sweetcommerce", [], {
    ...environment,
    NODE_ENV: "development",
    SWEETCOMMERCE_ENV: "development",
    SWEETCOMMERCE_API_PORT: String(apiPort),
    DATABASE_URL: apiUrl,
    SWEETCOMMERCE_IDENTITY_KEY: identityKey,
    SWEETCOMMERCE_ORIGIN: origin,
    ...(phone ? {
      SWEETCOMMERCE_PRIVATE_PHONE: "true",
      SWEETCOMMERCE_TERMS_VERSION: "phone-test-v1",
      SWEETCOMMERCE_TERMS_TEXT: "Private test orders only. No real payment or fulfilment.",
      SWEETCOMMERCE_PICKUP_DISPLAY: "Test pickup point",
    } : { SWEETCOMMERCE_OTP_MODE: "synthetic", SWEETCOMMERCE_SYNTHETIC_OTP: code }),
  }), "api.run");
  const worker = observeChild(logger, startPython("sweetcommerce.worker", [], {
    ...environment,
    SWEETCOMMERCE_ENV: "development",
    SWEETCOMMERCE_NOTICE_MODE: "synthetic",
    SWEETCOMMERCE_WORKER_DATABASE_URL: workerUrl,
  }), "worker.run");
  const productionBuild = !!phone || process.env.SWEETCOMMERCE_LOCAL_WEB_MODE === "production";
  const web = observeChild(logger, spawn(process.execPath, [
    next,
    productionBuild ? "start" : "dev", "frontend", "--hostname", "127.0.0.1", "--port", String(port),
  ], {
    stdio: "inherit",
    env: {
      ...environment,
      NODE_ENV: productionBuild ? "production" : "development",
      NEXT_TELEMETRY_DISABLED: "1",
      SWEETCOMMERCE_API_ORIGIN: "http://127.0.0.1:" + apiPort,
    },
  }), "web.run");

  const children = [api, worker, web];
  if (phone) {
    children.push(observeChild(logger, spawn(phone.cli, phone.args(port), {
      env: environment, stdio: "inherit",
    }), "phone.serve"));
    process.stdout.write("Private phone address once Serve is ready: " + origin + "\n");
  }
  const exits = children.map(waitForExit);
  const stop = () => children.forEach((child) => child.kill("SIGTERM"));
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
  try {
    process.exitCode = await Promise.race(exits);
  } finally {
    stop();
    await Promise.allSettled(exits);
    process.removeListener("SIGINT", stop);
    process.removeListener("SIGTERM", stop);
  }
}

main().catch(error => {
  logger.log("ERROR", "service.failed", { operation: "persistent.start", reason_code: "startup_failed" });
  const message = error instanceof Error && !(error instanceof TypeError) ? error.message : "Check the local PostgreSQL settings.";
  process.stderr.write("SweetCommerce Persistent could not start. " + message + "\n");
  process.exitCode = 1;
}).finally(async () => {
  logger.log("INFO", "service.stopped", { operation: "persistent.run" });
  await logger.close();
});
