"""Native Assist tool exposure, pipeline identity and realtime handoff."""

import asyncio
import json
from types import SimpleNamespace
from unittest import IsolatedAsyncioTestCase
from unittest.mock import AsyncMock, Mock, patch

import probatio
from homeassistant.components import conversation
from homeassistant.components.homeassistant.llm import GetLiveContextTool
from homeassistant.components.llm.llm import GetDateTimeTool
from homeassistant.core import Context
from homeassistant.exceptions import HomeAssistantError, Unauthorized
from homeassistant.helpers import chat_session, llm

from custom_components.realtime_voice_assistant import devices, hold_chat, realtime
from custom_components.realtime_voice_assistant.const import DOMAIN, TURN_OPTION


class TestNativeAssist(IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.hass = Mock(data={}, async_create_task=asyncio.create_task)
        self.hass.config.time_zone = "UTC"
        self.user = Mock(is_active=True)
        self.hass.auth.async_get_user = AsyncMock(return_value=self.user)
        self.request = conversation.ConversationInput(
            text="What time is it?",
            context=Context(user_id="alice"),
            conversation_id="chat",
            device_id="kitchen",
            satellite_id=None,
            language="en",
            agent_id="conversation.realtime_voice_assistant",
        )
        self.ctx = self.request.as_llm_context(DOMAIN)
        self.api = llm.APIInstance(
            api=SimpleNamespace(hass=self.hass),
            api_prompt="Kitchen: Desk lamp",
            llm_context=self.ctx,
            tools=[GetDateTimeTool(), GetLiveContextTool()],
            custom_serializer=llm.selector_serializer,
        )
        self.chat = conversation.ChatLog(self.hass, "chat", llm_api=self.api)
        self.chat.content[0] = conversation.SystemContent(
            content="Kitchen: Desk lamp\nUse metric units."
        )
        self.get_api = self.enterContext(
            patch.object(llm, "async_get_api", return_value=self.api)
        )
        client = Mock()
        self.ws = AsyncMock(closed=False)
        client.ws_connect = AsyncMock(return_value=self.ws)
        with patch.object(realtime, "async_get_clientsession", return_value=client):
            self.runtime = realtime.Runtime(
                self.hass, {"api_keys": ["test"], "access": "control", "voice": "amy"}
            )
        self.addAsyncCleanup(self.runtime.close)
        self.runtime.agent = SimpleNamespace(entity_id=self.request.agent_id)
        session = chat_session.ChatSession("chat")
        self.enterContext(chat_session.current_session.set(session))
        self.live = self.runtime.live()
        self.enterContext(realtime.TURN.set((self.live, "nonce")))
        self.result = Mock(options={TURN_OPTION: "nonce"})
        self.hass.data[realtime.tts.DATA_TTS_MANAGER] = SimpleNamespace(
            token_to_stream={"one": self.result}
        )
        processor = SimpleNamespace(
            response_audio=self.result,
            intent_agent=SimpleNamespace(id=self.request.agent_id),
        )
        run = SimpleNamespace(
            context=self.request.context, device_id="kitchen", _processor=processor
        )
        self.hass.data["assist_pipeline"] = SimpleNamespace(
            pipeline_runs=SimpleNamespace(_pipeline_runs={"pipeline": {"run": run}})
        )

    async def test_panel_holds_existing_chat_until_last_unsubscribe(self):
        session = chat_session.current_session.get()
        session.user_id = "alice"
        self.hass.data[chat_session.DATA_CHAT_SESSION] = {"chat": session}
        self.hass.data[chat_session.DATA_CHAT_SESSION_CLEANUP] = Mock()
        self.hass.config_entries.async_get_entry.return_value = SimpleNamespace(
            domain=DOMAIN, runtime_data=self.runtime
        )
        self.live.ws = self.ws
        connection = Mock(subscriptions={})
        connection.context.return_value = self.request.context
        msg = {"entry_id": "test", "conversation_id": "chat"}
        # Each WebSocket command starts outside the Assist pipeline context.
        with chat_session.current_session.set(None):
            first, second = [
                asyncio.create_task(
                    hold_chat.__wrapped__(self.hass, connection, dict(msg, id=sub))
                )
                for sub in (1, 2)
            ]
            await asyncio.sleep(0)

            self.assertEqual(session.in_use, 2)
            connection.subscriptions[1]()
            await first
            self.ws.close.assert_not_awaited()
            self.assertEqual(session.in_use, 1)
            connection.subscriptions[2]()
            await second
            self.assertEqual(session.in_use, 0)
            self.assertFalse(connection.subscriptions)
            self.assertFalse(self.runtime.chats)
            self.ws.close.assert_awaited_once()

    async def test_panel_cannot_hold_another_users_chat(self):
        session = chat_session.current_session.get()
        session.user_id = "bob"
        self.hass.data[chat_session.DATA_CHAT_SESSION] = {"chat": session}
        self.hass.config_entries.async_get_entry.return_value = SimpleNamespace(
            domain=DOMAIN, runtime_data=self.runtime
        )
        connection = Mock(subscriptions={})
        connection.context.return_value = self.request.context
        with self.assertRaises(Unauthorized):
            await hold_chat.__wrapped__(
                self.hass,
                connection,
                {"id": 1, "entry_id": "test", "conversation_id": "chat"},
            )
        self.assertFalse(connection.subscriptions)
        self.assertEqual(session.in_use, 0)

    async def test_native_schemas_and_current_permissions(self):
        script = Mock(
            parameters=probatio.Schema({probatio.Required("room"): str}),
            description="Start cleaning",
        )
        script.name = "script__clean"
        script.annotations.read_only = False
        self.api.tools.append(script)
        with patch.object(
            realtime,
            "receive",
            side_effect=[{"type": "session.created"}, {"type": "session.updated"}],
        ):
            await self.live.connect(self.ctx, self.chat)
        session = self.ws.send_json.await_args.args[0]["session"]
        self.assertIn(self.chat.content[0].content, session["instructions"])
        tools = {spec["name"]: spec for spec in session["tools"]}
        self.assertEqual(set(tools), {t.name for t in self.api.tools})
        self.assertEqual(tools[script.name]["parameters"]["required"], ["room"])
        self.assertIn("area", tools[devices.LIVE]["parameters"]["properties"])
        json.dumps(session)
        read = await devices.describe_assist(self.hass, self.api, "read", "Read only")
        self.assertNotIn(script.name, {tool["name"] for tool in read.tools})
        self.user.permissions.check_entity.return_value = False
        event = {
            "name": script.name,
            "arguments": '{"room":"Kitchen"}',
            "call_id": "id",
        }
        self.assertIn(
            "error", await devices.invoke(event, self.request, self.chat, "control")
        )
        script.async_call.assert_not_called()

    async def test_only_assist_tools_are_advertised_and_executed(self):
        self.hass.services.has_service.return_value = True
        script = Mock(
            parameters=probatio.Schema({probatio.Required("period"): str}),
            description="Retrieve a forecast",
            async_call=AsyncMock(return_value=llm.ToolResult(data={"high": 21})),
        )
        script.name = "script__local_forecast"
        script.annotations.read_only = False
        self.api.tools = [script]
        _, assist = await self.live.prepare_assist(self.ctx, None)
        self.assertEqual([t["name"] for t in assist.tools], [script.name])
        self.assertNotIn("forecast", assist.prompt.lower())
        event = {
            "name": script.name,
            "arguments": '{"period":"daily"}',
            "call_id": "id",
        }
        for access in ("off", "read"):
            self.assertIn(
                "error", await devices.invoke(event, self.request, self.chat, access)
            )
        script.async_call.assert_not_awaited()
        result = await devices.invoke(event, self.request, self.chat, "control")
        self.assertEqual(result, {"success": True, "result": {"high": 21}})
        self.api.tools = []
        self.assertIn(
            "error", await devices.invoke(event, self.request, self.chat, "control")
        )
        script.async_call.assert_awaited_once()

    async def test_device_change_refreshes_prompt_and_removes_stale_tools(self):
        with patch.object(
            realtime,
            "receive",
            side_effect=[
                {"type": "session.created"},
                {"type": "session.updated"},
                {"type": "session.updated"},
            ],
        ):
            await self.live.connect(self.ctx)
            self.assertIn(devices.LIVE, self.live.tool_names)
            self.api.api_prompt = "Garage"
            self.api.tools = []
            self.ctx.device_id = "garage"
            await self.live.connect(self.ctx)
        self.runtime.client.ws_connect.assert_awaited_once()
        session = self.ws.send_json.await_args.args[0]["session"]
        self.assertEqual(session["tools"], [])
        self.assertFalse(self.live.tool_names)
        self.assertIn("Garage", session["instructions"])
        self.assertNotIn("Desk lamp", session["instructions"])

    def test_mismatched_run_and_chat_owner(self):
        self.result.options[TURN_OPTION] = "other"
        self.assertIsNone(self.runtime.voice_context(self.live, "en"))
        self.result.options[TURN_OPTION] = "nonce"
        chat_session.current_session.get().user_id = "bob"
        with self.assertRaises(HomeAssistantError):
            self.runtime.voice_context(self.live, "en")

    async def test_voice_stream_uses_one_socket_and_no_discovery_turn(self):
        events = asyncio.Queue()

        def emit(kind, **kwargs):
            events.put_nowait({"type": kind, **kwargs})

        async def receive(ws):
            return await events.get()

        self.enterContext(patch.object(realtime, "receive", side_effect=receive))
        self.enterContext(patch.object(self.live, "local_clock", return_value="noon"))
        # Both the socket and the API must be started before either can finish.
        opening = asyncio.Event()

        async def connect(*args, **kwargs):
            opening.set()
            return self.ws

        async def api(hass, api_id, ctx):
            await opening.wait()
            self.assertEqual(ctx, self.ctx)
            emit("session.created")
            return self.api

        self.runtime.client.ws_connect.side_effect = connect
        self.get_api.side_effect = api

        async def send(message):
            match message["type"]:
                case "session.update":
                    emit("session.updated")
                case "input_audio_buffer.append" if message["audio"] != "A" * 6400:
                    emit(
                        "conversation.item.input_audio_transcription.completed",
                        transcript=self.request.text,
                    )
                    emit(
                        "response.function_call_arguments.done",
                        name="llm__GetDateTime",
                        arguments="{}",
                        call_id="id",
                    )
                case "conversation.item.create":
                    self.assertEqual(message["item"]["type"], "function_call_output")
                    self.assertIn("date", json.loads(message["item"]["output"]))
                    emit("response.output_audio.delta", delta="AQI=")
                    emit("response.output_audio_transcript.delta", delta="Noon")

        self.ws.send_json.side_effect = send

        async def audio():
            yield b"\x01\x02" * 1600

        async def invoke(event):
            return await devices.invoke(event, self.request, self.chat, "control")

        async with asyncio.timeout(3):
            self.assertEqual(
                await self.runtime.listen(audio(), "en"), self.request.text
            )
            self.assertEqual(len(self.chat.content), 1)
            self.get_api.side_effect = None
            stream = self.runtime.stream(self.request, self.chat, invoke)
            self.assertEqual(await anext(stream), {"role": "assistant"})
            self.assertEqual(await anext(stream), {"content": "Noon"})
            frames = self.result.async_set_audio_stream.call_args.args[1]
            self.assertEqual(await anext(frames), b"\x01\x02")
            emit("response.done")
            self.assertEqual([delta async for delta in stream], [])
            await frames.aclose()
            self.assertEqual(self.chat.content[-1].tool_name, "llm__GetDateTime")
            await self.live.connect(self.ctx)
        self.runtime.client.ws_connect.assert_awaited_once()
        self.assertEqual(self.get_api.await_count, 2)
        messages = [call.args[0] for call in self.ws.send_json.await_args_list]
        self.assertEqual(sum(m["type"] == "session.update" for m in messages), 1)
        self.assertIn(self.api.api_prompt, messages[0]["session"]["instructions"])
        self.assertEqual(
            sum(m["type"] == "conversation.item.create" for m in messages), 1
        )
