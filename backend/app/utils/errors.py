class AppError(Exception):
    """Domain error carrying an HTTP status code and a user-facing message."""

    def __init__(self, message: str, status_code: int = 400):
        super().__init__(message)
        self.message = message
        self.status_code = status_code


class JobCancelled(Exception):
    pass
