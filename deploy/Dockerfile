FROM python:3.12-slim

# Create unprivileged user and an app directory owned by it
RUN useradd -m -u 1000 appuser && mkdir -p /app && chown appuser:appuser /app

WORKDIR /app

# Install uv (same tool used for local development and CI)
RUN pip install --no-cache-dir uv==0.11.1

ENV UV_LINK_MODE=copy \
    PATH="/app/.venv/bin:$PATH"

COPY --chown=appuser:appuser pyproject.toml uv.lock ./

USER appuser

# Install locked runtime dependencies first for better layer caching
RUN uv sync --frozen --no-dev --no-install-project --no-cache

COPY --chown=appuser:appuser . .
RUN uv sync --frozen --no-dev --no-editable --no-cache

COPY --chown=appuser:appuser deploy/entrypoint.sh /entrypoint.sh
RUN chmod +x /entrypoint.sh

EXPOSE 8000
ENTRYPOINT ["/entrypoint.sh"]
