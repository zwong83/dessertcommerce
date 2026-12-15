from http import HTTPStatus

from sweetcommerce.enums.problems import ProblemCode


class Problem(Exception):
    def __init__(self, code: str, status: int, message: str, retry_after: int | None = None):
        super().__init__(message)
        self.code = code
        self.status = status
        self.retry_after = retry_after


class ValidationProblem(Problem):
    def __init__(self, message: str = "Check the submitted information."):
        super().__init__(ProblemCode.VALIDATION, HTTPStatus.UNPROCESSABLE_ENTITY, message)


class AuthenticationRequired(Problem):
    def __init__(self, message: str = "Sign in to continue."):
        super().__init__(ProblemCode.UNAUTHENTICATED, HTTPStatus.UNAUTHORIZED, message)


class AccessDenied(Problem):
    def __init__(self, message: str):
        super().__init__(ProblemCode.FORBIDDEN, HTTPStatus.FORBIDDEN, message)


class ResourceNotFound(Problem):
    def __init__(self, message: str):
        super().__init__(ProblemCode.NOT_FOUND, HTTPStatus.NOT_FOUND, message)


class VersionConflict(Problem):
    def __init__(self, message: str):
        super().__init__(ProblemCode.VERSION_CONFLICT, HTTPStatus.CONFLICT, message)


class InvalidTransition(Problem):
    def __init__(self, message: str):
        super().__init__(ProblemCode.INVALID_TRANSITION, HTTPStatus.CONFLICT, message)


class DependencyUnavailable(Problem):
    def __init__(self, message: str = "The ordering service is temporarily unavailable."):
        super().__init__(ProblemCode.DEPENDENCY_UNAVAILABLE, HTTPStatus.SERVICE_UNAVAILABLE, message)


def validation(message: str = "Check the submitted information.") -> ValidationProblem:
    return ValidationProblem(message)


def unavailable() -> DependencyUnavailable:
    return DependencyUnavailable()
