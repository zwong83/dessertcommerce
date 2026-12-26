"""Private FastAPI service for the password-protected Vercel test site."""

import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent / "backend"))
os.environ.setdefault("SWEETCOMMERCE_LOG_DIR", "/tmp/sweetcommerce-api")

from sweetcommerce.api import create_app
from sweetcommerce.log import LogUtil

from deploy.vercel.staging import EncryptedObjects, api_settings

settings = api_settings()
LogUtil.configure("api")
app = create_app(settings, objects=EncryptedObjects(settings.dsn, settings.identity_key))
