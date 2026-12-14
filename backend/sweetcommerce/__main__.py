import os

import uvicorn

from .api import create_app
from .problems import Problem
from sweetcommerce.log import LogUtil, LogLevel


def main() -> None:
    LogUtil.configure("api")
    try:
        run_api()
    except BaseException as error:
        if not isinstance(error, (KeyboardInterrupt, SystemExit)):
            LogUtil.log("process.failed", "Service stopped unexpectedly.", level=LogLevel.ERROR, feature="runtime", error=error)
        raise
    finally:
        LogUtil.log("process.stopped", "Service stopped.", feature="runtime", operation="stop")
        LogUtil.shutdown()


def run_api() -> None:
    try:
        port = int(os.environ.get("SWEETCOMMERCE_API_PORT", "8000"))
        if not 1024 <= port <= 65535:
            raise ValueError
        app = create_app()
    except (Problem, ValueError) as error:
        LogUtil.log("process.configuration.failed", "API configuration is invalid.", level=LogLevel.ERROR,
             feature="runtime", operation="start", error=error)
        raise SystemExit("SweetCommerce API configuration is invalid.") from None
    uvicorn.run(app, host="127.0.0.1", port=port, access_log=False)


if __name__ == "__main__":
    main()
