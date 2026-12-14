import logging
from uuid import uuid4

import pytest

from sweetcommerce.log import LogLevel, LogUtil


def test_enum_levels_and_convenience_methods_use_the_same_safe_writer(tmp_path):
    writer = LogUtil.configure("api", directory=tmp_path, run_id=str(uuid4()), level=LogLevel.DEBUG)
    try:
        for level in LogLevel:
            assert level.severity == getattr(logging, level.value)
            getattr(LogUtil, level.value.lower())(
                f"demo.{level.value.lower()}", "Fixed diagnostic message.",
                password="SECRET_PASSWORD", outcome="SECRET_OUTCOME",
            )
        LogUtil.log("demo.explicit", "Explicit enum level.", level=LogLevel.INFO)
    finally:
        LogUtil.shutdown()
    text = (writer.directory / "application.log").read_text(encoding="utf-8")
    errors = (writer.directory / "error.log").read_text(encoding="utf-8")
    for level in LogLevel:
        line = next(line for line in text.splitlines() if f"] demo.{level.value.lower()} " in line)
        assert f" {level.value} " in line
        assert (line in errors) == (level.severity >= LogLevel.ERROR.severity)
    assert "SECRET" not in text and "outcome=" not in text
    assert "demo.explicit" in text and "demo.explicit" not in errors


def test_enum_filtering_and_existing_environment_values_remain_compatible(tmp_path, monkeypatch):
    monkeypatch.setenv("SWEETCOMMERCE_LOG_LEVEL", "WARNING")
    writer = LogUtil.configure("api", directory=tmp_path, run_id=str(uuid4()))
    try:
        LogUtil.info("demo.hidden", "Below the configured level.")
        LogUtil.warning("demo.visible", "At the configured level.")
    finally:
        LogUtil.shutdown()
    text = (writer.directory / "application.log").read_text(encoding="utf-8")
    assert "demo.hidden" not in text and "demo.visible" in text
    assert LogLevel.parse("INFO") is LogLevel.INFO
    assert LogLevel.parse("invalid") is LogLevel.INFO


def test_class_decorator_keeps_trace_context_and_safe_standalone_errors(tmp_path):
    writer = LogUtil.configure("api", directory=tmp_path, run_id=str(uuid4()))

    @LogUtil.operation("demo.calculate", level=LogLevel.INFO)
    def calculate(fail=False):
        if fail:
            raise RuntimeError("SECRET_EXCEPTION_MESSAGE")
        LogUtil.info("demo.calculated", "Calculation completed.")
        return 42

    try:
        with LogUtil.span("demo.parent", feature="demo"):
            parent = LogUtil.current_ids()
            assert calculate() == 42
            with pytest.raises(RuntimeError):
                calculate(fail=True)
    finally:
        LogUtil.shutdown()
    text = (writer.directory / "application.log").read_text(encoding="utf-8")
    errors = (writer.directory / "error.log").read_text(encoding="utf-8")
    assert text.count("business.operation.completed") == 1
    assert "business.operation.failed" in errors
    assert 'feature="demo"' in text
    assert f'trace_id="{parent["trace_id"]}"' in text
    assert f'parent_span_id="{parent["span_id"]}"' in text
    assert "SECRET" not in text
