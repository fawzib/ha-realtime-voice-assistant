"""Exercise Nova session updates without cloud credentials."""

import asyncio
import time
from datetime import datetime
from unittest import IsolatedAsyncioTestCase
from unittest.mock import AsyncMock, Mock, patch

import aiohttp
from aiohttp import web
from aiohttp.test_utils import TestServer
from homeassistant.core import Context
from homeassistant.helpers import llm

from custom_components.realtime_voice_assistant import realtime
from custom_components.realtime_voice_assistant.config_flow import schema
from custom_components.realtime_voice_assistant.const import (
    DOMAIN,
    PROMPT,
    SPEECH_PROMPT,
)


class TestPrompts(IsolatedAsyncioTestCase):
    def setUp(self):
        self.runtime = Mock(
            cfg={"voice": "tiffany", "access": "off", "api_keys": ["test"]}
        )
        self.runtime.hass.config.time_zone = "America/New_York"
        self.ws = AsyncMock(closed=False)
        self.runtime.client.ws_connect = AsyncMock(return_value=self.ws)

    async def test_defaults(self):
        self.assertIn("You are Realtime Voice Assistant,", PROMPT)
        for previous in ({}, {"voice": "amy"}):
            fields = {key.schema: key for key in schema(previous).schema}
            self.assertEqual(fields["prompt"].description["suggested_value"], PROMPT)
            self.assertEqual(
                fields["speech_prompt"].description["suggested_value"], SPEECH_PROMPT
            )

    async def test_clock_refreshes_across_midnight(self):
        live = realtime.Live(self.runtime)
        with (
            patch.object(realtime.dt_util, "now") as now,
            patch.object(
                realtime,
                "receive",
                side_effect=[
                    {"type": "session.created"},
                    {"type": "session.updated"},
                    {"type": "rate_limits.updated"},
                    {"type": "session.updated"},
                ],
            ),
        ):
            now.return_value = datetime.fromisoformat("2026-12-22T23:59:45-05:00")
            await live.connect()
            # Even a socket older than the former 430-second cutoff is reusable.
            with patch("time.monotonic", return_value=time.monotonic() + 600):
                await live.connect()
            self.assertEqual(self.ws.send_json.await_count, 1)
            session = self.ws.send_json.await_args.args[0]["session"]
            for part in (
                PROMPT,
                SPEECH_PROMPT,
                "Tuesday",
                "2026-12-22T23:59-05:00",
                "America/New_York",
            ):
                self.assertIn(part, session["instructions"])
            self.assertNotIn("tools", session)
            now.return_value = datetime.fromisoformat("2026-12-23T00:00:04-05:00")
            await live.connect()
            updated = self.ws.send_json.await_args.args[0]["session"]["instructions"]
            self.assertIn("Wednesday, 2026-12-23T00:00-05:00", updated)
            self.assertNotIn("2026-12-22", updated)
            self.runtime.client.ws_connect.assert_awaited_once()
            self.assertGreater(
                self.runtime.client.ws_connect.call_args.kwargs["heartbeat"], 0
            )

    async def test_same_socket_after_interruption_and_clock_change(self):
        connections = []
        cancelled = asyncio.Event()
        output = realtime.Output(self.runtime)

        async def nova(request):
            ws = web.WebSocketResponse()
            await ws.prepare(request)
            connections.append(ws)
            await ws.send_json({"type": "session.created"})
            async for message in ws:
                data = message.json()
                match data["type"]:
                    case "session.update":
                        await ws.send_json({"type": "session.updated"})
                    case "conversation.item.create":
                        text = data["item"]["content"][0]["text"]
                        await ws.send_json(
                            {"type": "response.output_audio.delta", "delta": "AQI="}
                        )
                        await ws.send_json(
                            {
                                "type": "response.output_audio_transcript.delta",
                                "delta": text,
                            }
                        )
                        if text != "stop me":
                            await ws.send_json({"type": "response.done"})
                    case "response.cancel":
                        cancelled.set()
                        await ws.send_json(
                            {
                                "type": "response.output_audio_transcript.delta",
                                "delta": "stale",
                            }
                        )
                        await ws.send_json(
                            {
                                "type": "response.done",
                                "response": {"status": "cancelled"},
                            }
                        )
            return ws

        app = web.Application()
        app.router.add_get("/", nova)
        async with (
            asyncio.timeout(5),
            TestServer(app) as server,
            aiohttp.ClientSession() as client,
        ):
            self.runtime.client = client
            self.enterContext(patch.object(realtime, "URL", server.make_url("/")))
            live = realtime.Live(self.runtime)
            self.enterContext(
                patch.object(
                    live,
                    "local_clock",
                    side_effect=["10:00", "10:01", "10:15", "10:16"],
                )
            )
            try:
                self.assertEqual(await live.run(text="first"), "first")
                socket = live.ws
                turn = asyncio.create_task(live.run(text="stop me", output=output))
                self.assertEqual(await output.text.get(), "stop me")
                turn.cancel()
                with self.assertRaises(asyncio.CancelledError):
                    await turn
                self.assertTrue(cancelled.is_set())
                self.assertEqual(await live.run(text="last"), "last")
                self.assertIs(live.ws, socket)
                self.assertEqual(len(connections), 1)
                self.assertFalse(socket.closed)
                await connections[0].close()
                await live.idle
                self.assertTrue(socket.closed)
                self.assertEqual(await live.run(text="resume"), "resume")
                self.assertIn("first", live.history)
                self.assertEqual(len(connections), 2)
                socket = live.ws
            finally:
                await live.close()
            self.assertTrue(socket.closed)

    async def test_rejected_update_reconnects_with_history(self):
        self.runtime.cfg.update(access="read", prompt="Custom", speech_prompt="")
        live = realtime.Live(self.runtime)
        ctx = llm.LLMContext(DOMAIN, Context(), "en", "conversation", None)
        api = llm.APIInstance(
            api=Mock(), api_prompt="Desk light", llm_context=ctx, tools=[]
        )
        with (
            patch.object(llm, "async_get_api", return_value=api),
            patch.object(live, "local_clock", side_effect=["before", "after", "after"]),
            patch.object(
                realtime,
                "receive",
                side_effect=[
                    {"type": "session.created"},
                    {"type": "session.updated"},
                    RuntimeError("rejected"),
                    {"type": "session.created"},
                    {"type": "session.updated"},
                ],
            ),
        ):
            await live.connect(ctx)
            live.recent.append(["question", "answer", ""])
            await live.connect(ctx)
        self.ws.close.assert_awaited_once()
        session = self.ws.send_json.await_args.args[0]["session"]
        for part in ("after", "Custom", "question", "Desk light"):
            self.assertIn(part, session["instructions"])
        self.assertNotIn(SPEECH_PROMPT, session["instructions"])
        self.assertNotIn("tools", session)

    def test_playback_is_verbatim(self):
        self.runtime.cfg.update(access="control", prompt="Custom")
        live = realtime.Live(self.runtime, playback=True)
        self.assertEqual(live.local_clock(), "")
        self.assertEqual(live.access, "off")
        self.assertIn(SPEECH_PROMPT, live.prompt)
        self.assertIn("verbatim", live.prompt)
        self.assertNotIn("Custom", live.prompt)
