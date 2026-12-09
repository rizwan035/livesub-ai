import os
import shutil
import tempfile

_tmp = tempfile.mkdtemp(prefix="livesub-test-")
os.environ["STORAGE_DIR"] = _tmp

import pytest  # noqa: E402

from app.models.db import init_db  # noqa: E402


@pytest.fixture(autouse=True, scope="session")
def _db():
    init_db()
    yield
    shutil.rmtree(_tmp, ignore_errors=True)
