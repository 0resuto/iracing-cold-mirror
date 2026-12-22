import redis as sync_redis
import redis.asyncio as redis
from redis.backoff import NoBackoff
from redis.retry import Retry

from telemetry.config import settings

redis_client = redis.Redis(
    host=settings.redis_host, port=settings.redis_port, db=0, decode_responses=True
)

# Fail fast when Redis is unreachable: fail-open paths (e.g. the login rate
# limiter) must not stall for seconds on redis-py's default retry/backoff.
redis_sync = sync_redis.Redis(
    host=settings.redis_host,
    port=settings.redis_port,
    db=0,
    decode_responses=True,
    socket_connect_timeout=2,
    socket_timeout=2,
    retry=Retry(NoBackoff(), 0),
)
