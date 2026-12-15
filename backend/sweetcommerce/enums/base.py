"""String-valued enums with descriptive metadata that is not serialized."""
from enum import StrEnum
from typing import Self


class DescribedStrEnum(StrEnum):
    """Define members as (code, description); the code alone remains the value."""

    _description: str

    def __new__(cls, code: str, description: str) -> Self:
        if not isinstance(code, str) or not isinstance(description, str):
            raise TypeError("Enum codes and descriptions must be strings.")
        member = str.__new__(cls, code)
        member._value_ = code
        member._description = description
        return member

    @property
    def code(self) -> str:
        """Stable value used by database records, API payloads and lookups."""
        return self.value

    @property
    def description(self) -> str:
        """Human-readable metadata; does not replace existing UI/error messages."""
        return self._description
