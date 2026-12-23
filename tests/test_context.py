"""Exercise Nova session updates without cloud credentials."""

from datetime import datetime
from unittest import IsolatedAsyncioTestCase
from unittest.mock import AsyncMock, Mock, patch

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
                    {"type": "session.updated"},
                ],
            ),
        ):
            now.return_value = datetime.fromisoformat("2026-12-22T23:59:45-05:00")
            await live.connect()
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
