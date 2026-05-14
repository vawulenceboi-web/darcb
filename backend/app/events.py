from __future__ import annotations

import asyncio
import json
from datetime import datetime, timezone
from typing import Any, Awaitable, Callable

from fastapi import WebSocket
from redis import Redis
from redis.asyncio import Redis as AsyncRedis

from .config import settings


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def make_event(event_type: str, payload: dict[str, Any]) -> dict[str, Any]:
    return {
        'event_type': event_type,
        'payload': payload,
        'timestamp': _now_iso(),
        'source': 'fastapi-backend',
    }


class WebSocketHub:
    def __init__(self) -> None:
        self._connections: set[WebSocket] = set()
        self._lock = asyncio.Lock()

    async def connect(self, websocket: WebSocket) -> None:
        await websocket.accept()
        async with self._lock:
            self._connections.add(websocket)

    async def disconnect(self, websocket: WebSocket) -> None:
        async with self._lock:
            self._connections.discard(websocket)

    async def broadcast_json(self, payload: dict[str, Any]) -> None:
        async with self._lock:
            targets = list(self._connections)

        stale: list[WebSocket] = []
        for ws in targets:
            try:
                await ws.send_json(payload)
            except Exception:
                stale.append(ws)

        if not stale:
            return

        async with self._lock:
            for ws in stale:
                self._connections.discard(ws)

    async def connection_count(self) -> int:
        async with self._lock:
            return len(self._connections)


class EventBus:
    def __init__(self, *, redis_url: str, channel: str) -> None:
        self.redis_url = redis_url
        self.channel = channel
        self._sync_client: Redis | None = None
        self._listener_task: asyncio.Task[None] | None = None
        self._stop = asyncio.Event()

    def _sync(self) -> Redis:
        if self._sync_client is None:
            self._sync_client = Redis.from_url(self.redis_url, decode_responses=True)
        return self._sync_client

    def publish(self, event: dict[str, Any]) -> bool:
        try:
            payload = json.dumps(event, ensure_ascii=True)
            self._sync().publish(self.channel, payload)
            return True
        except Exception:
            return False

    async def start(self, on_message: Callable[[dict[str, Any]], Awaitable[None]]) -> None:
        if self._listener_task is not None and not self._listener_task.done():
            return

        self._stop.clear()
        self._listener_task = asyncio.create_task(self._listen_loop(on_message))

    async def stop(self) -> None:
        self._stop.set()
        if self._listener_task is not None:
            self._listener_task.cancel()
            try:
                await self._listener_task
            except asyncio.CancelledError:
                pass
            self._listener_task = None

    async def _listen_loop(self, on_message: Callable[[dict[str, Any]], Awaitable[None]]) -> None:
        redis: AsyncRedis | None = None
        pubsub = None
        try:
            redis = AsyncRedis.from_url(self.redis_url, decode_responses=True)
            pubsub = redis.pubsub(ignore_subscribe_messages=True)
            await pubsub.subscribe(self.channel)

            while not self._stop.is_set():
                message = await pubsub.get_message(timeout=1.0)
                if not message:
                    await asyncio.sleep(0.05)
                    continue
                if message.get('type') != 'message':
                    continue

                data = message.get('data')
                if not isinstance(data, str):
                    continue

                try:
                    parsed = json.loads(data)
                except json.JSONDecodeError:
                    continue

                if isinstance(parsed, dict):
                    await on_message(parsed)
        except asyncio.CancelledError:
            raise
        except Exception:
            # Listener is best-effort; API stays up if Redis is unavailable.
            return
        finally:
            if pubsub is not None:
                await pubsub.close()
            if redis is not None:
                await redis.close()


hub = WebSocketHub()
event_bus = EventBus(redis_url=settings.redis_url, channel=settings.event_bus_channel)


def publish_event(event_type: str, payload: dict[str, Any]) -> bool:
    return event_bus.publish(make_event(event_type, payload))
