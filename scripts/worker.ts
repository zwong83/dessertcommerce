// Keep the established npm entry point while the Worker runs in Python.
import { startPython, waitForExit } from "./python-runtime";
import { initializeRun, observeChild } from "./logging-runtime";

const logger = initializeRun("worker-launcher");
const worker = observeChild(logger, startPython("sweetcommerce.worker"), "worker.run");
const stop = () => worker.kill("SIGTERM");
process.once("SIGINT", stop);
process.once("SIGTERM", stop);
waitForExit(worker)
  .then((code) => { process.exitCode = code; })
  .catch(() => {
    process.stderr.write("The Python worker could not start. Check the local Python environment.\n");
    process.exitCode = 1;
  })
  .finally(async () => {
    process.removeListener("SIGINT", stop);
    process.removeListener("SIGTERM", stop);
    await logger.close();
  });
