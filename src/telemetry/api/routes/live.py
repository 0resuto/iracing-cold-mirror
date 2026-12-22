import asyncio
import logging
import secrets

import anyio
from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from telemetry.config import settings
from telemetry.redis import redis_client

logger = logging.getLogger(__name__)
router = APIRouter()


@router.websocket("/ws/telemetry/live")
async def websocket_telemetry(websocket: WebSocket):
    await websocket.accept()

    try:
        snapshot = await redis_client.get("telemetry:latest")
        if snapshot:
            text = snapshot.decode("utf-8") if isinstance(snapshot, bytes) else snapshot
            await websocket.send_text(text)
    except Exception as e:
        logger.warning("Could not fetch initial snapshot: %s", e)

    pubsub = redis_client.pubsub()
    await pubsub.subscribe("telemetry:stream")

    async def writer():
        async for message in pubsub.listen():
            if message["type"] == "message":
                await websocket.send_text(message["data"])

    async def reader():
        while True:
            await websocket.receive()

    try:
        async with anyio.create_task_group() as tg:
            tg.start_soon(writer)
            tg.start_soon(reader)
    except WebSocketDisconnect:
        logger.info("Client disconnected cleanly")
    except Exception as e:
        logger.debug("WebSocket closed with exception: %s", e)
    finally:
        try:
            await pubsub.unsubscribe("telemetry:stream")
        except Exception:
            pass
        finally:
            await pubsub.close()


@router.websocket("/ws/telemetry/publish")
async def websocket_publish_telemetry(websocket: WebSocket):
    if not settings.api_key or not settings.api_key.strip():
        logger.warning("Rejecting telemetry publisher: API_KEY is not configured")
        await websocket.close(code=4003, reason="API key is not configured")
        return

    token = websocket.headers.get("X-API-Key")
    if not token or not secrets.compare_digest(
        token.encode("utf-8"), settings.api_key.encode("utf-8")
    ):
        await websocket.close(code=4003, reason="Forbidden")
        return

    await websocket.accept()
    logger.info("Publisher connected")
    try:
        while True:
            data = await websocket.receive_text()
            try:
                await redis_client.set("telemetry:latest", data)
                await redis_client.publish("telemetry:stream", data)
            except Exception as e:
                logger.error("Error publishing data: %s", e)
                await asyncio.sleep(0.5)
    except WebSocketDisconnect:
        logger.info("Publisher disconnected")
    except Exception as e:
        logger.error("Publisher error: %s", e)
