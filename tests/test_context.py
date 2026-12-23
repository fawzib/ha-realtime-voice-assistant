"""Exercise Nova session updates and weather calls without cloud credentials."""

import asyncio
from datetime import datetime
from types import SimpleNamespace
from unittest import IsolatedAsyncioTestCase
from unittest.mock import AsyncMock, Mock, patch

from homeassistant.components import conversation
from homeassistant.core import Context, State
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import llm

from custom_components.amazon_nova_sonic import async_migrate_entry, devices, realtime
from custom_components.amazon_nova_sonic.config_flow import schema
from custom_components.amazon_nova_sonic.const import (
    DOMAIN,
    LEGACY_PROMPT,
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

    async def test_defaults_and_migration(self):
        for previous in ({}, {"voice": "amy"}):
            fields = {key.schema: key for key in schema(previous).schema}
            self.assertEqual(fields["prompt"].description["suggested_value"], PROMPT)
            self.assertEqual(
                fields["speech_prompt"].description["suggested_value"], SPEECH_PROMPT
            )
        for system, speech, expected in [
            (LEGACY_PROMPT, "", (PROMPT, SPEECH_PROMPT)),
            ("Custom", "Calm", ("Custom", "Calm")),
            ("", "Calm", ("", "Calm")),
        ]:
            hass = Mock()
            entry = SimpleNamespace(
                version=1,
                minor_version=1,
                data={"prompt": system, "speech_prompt": speech},
            )
            self.assertTrue(await async_migrate_entry(hass, entry))
            saved = hass.config_entries.async_update_entry.call_args.kwargs
            self.assertEqual(saved["minor_version"], 2)
            self.assertEqual(
                (saved["data"]["prompt"], saved["data"]["speech_prompt"]), expected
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
        for part in ("after", "Custom", "question", "GetWeatherForecast"):
            self.assertIn(part, session["instructions"])
        self.assertNotIn(SPEECH_PROMPT, session["instructions"])
        self.assertIn("GetWeatherForecast", [spec["name"] for spec in session["tools"]])

    def test_playback_is_verbatim(self):
        self.runtime.cfg.update(access="control", prompt="Custom")
        live = realtime.Live(self.runtime, playback=True)
        self.assertEqual(live.local_clock(), "")
        self.assertEqual(live.access, "off")
        self.assertIn(SPEECH_PROMPT, live.prompt)
        self.assertIn("verbatim", live.prompt)
        self.assertNotIn("Custom", live.prompt)


class TestWeather(IsolatedAsyncioTestCase):
    def setUp(self):
        self.hass = Mock(data={}, async_create_task=asyncio.create_task)
        self.user = Mock(is_active=True)
        self.hass.auth.async_get_user = AsyncMock(return_value=self.user)
        self.hass.states.async_all.return_value = [
            State(
                "weather.home",
                "sunny",
                {"friendly_name": "Home", "temperature_unit": "°C"},
            )
        ]
        self.call = self.hass.services.async_call = AsyncMock(
            return_value={
                "weather.home": {
                    "forecast": [{"datetime": "2026-12-23", "temperature": 12}]
                }
            }
        )
        self.request = conversation.ConversationInput(
            text="Weather today?",
            context=Context(user_id="test"),
            conversation_id="chat",
            device_id=None,
            satellite_id=None,
            language="en",
            agent_id="conversation.nova",
        )
        api = llm.APIInstance(
            api=SimpleNamespace(hass=self.hass),
            api_prompt="",
            llm_context=self.request.as_llm_context(DOMAIN),
            tools=[],
        )
        self.chat = conversation.ChatLog(self.hass, "chat", llm_api=api)
        self.enterContext(patch.object(llm, "async_get_api", return_value=api))
        self.exposed = self.enterContext(
            patch.object(devices, "async_should_expose", return_value=True)
        )

    async def forecast(self, access="read", arguments="{}"):
        event = {"name": "GetWeatherForecast", "call_id": "id", "arguments": arguments}
        return await devices.invoke(event, self.request, self.chat, access)

    async def test_read_only_daily_forecast(self):
        result = await self.forecast()
        self.assertEqual(result["forecast"][0]["temperature"], 12)
        self.assertEqual(result["units"]["temperature_unit"], "°C")
        self.call.assert_awaited_once_with(
            "weather",
            "get_forecasts",
            {"type": "daily"},
            target={"entity_id": "weather.home"},
            blocking=True,
            return_response=True,
            context=self.request.context,
        )

    async def test_exposure_and_permission_checks(self):
        self.assertEqual(
            await devices.allowed_tools(self.hass, self.chat.llm_api, "off"), {}
        )
        self.assertIn("error", await self.forecast("off"))
        self.exposed.return_value = False
        self.assertIn("error", await self.forecast())
        self.exposed.return_value = True
        self.user.permissions.check_entity.return_value = False
        self.assertIn("error", await self.forecast("control"))
        self.call.assert_not_awaited()

    async def test_ambiguous_and_unsupported(self):
        self.hass.states.async_all.return_value.append(
            State("weather.office", "cloudy")
        )
        self.assertIn("error", await self.forecast())
        self.call.assert_not_awaited()
        self.call.side_effect = HomeAssistantError("Unsupported forecast")
        self.assertIn("error", await self.forecast(arguments='{"name":"Home"}'))
        self.call.assert_awaited_once()
