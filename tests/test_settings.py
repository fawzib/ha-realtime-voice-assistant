"""Validate Realtime Voice Assistant's shared settings using the integration options flow."""

from types import SimpleNamespace
from unittest import IsolatedAsyncioTestCase
from unittest.mock import Mock

from custom_components.realtime_voice_assistant.config_flow import Options
from custom_components.realtime_voice_assistant.const import AUTO_LANGUAGE
from custom_components.realtime_voice_assistant.realtime import Live


class TestSettings(IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.entry = SimpleNamespace(
            data={"api_keys": ["test-only-key"], "access": "off", "voice": "amy"}
        )
        self.flow = Options()
        self.flow.hass = Mock()
        self.flow.handler = "test-entry"
        registry = self.flow.hass.config_entries
        registry.async_get_known_entry.return_value = self.entry
        self.update = registry.async_update_entry
        form = await self.flow.async_step_init()
        self.schema = form["data_schema"]

    async def test_save_preserves_keys_and_applies_reply_language(self):
        fields = {key.schema for key in self.schema.schema}
        self.assertNotIn("api_keys", fields)
        data = self.schema({"reply_language": "fr", "prompt": "Be concise."})
        result = await self.flow.async_step_init(data)
        self.assertEqual(result["type"], "create_entry")
        cfg = self.update.call_args.kwargs["data"]
        self.assertEqual(cfg["api_keys"], self.entry.data["api_keys"])
        self.assertEqual(cfg["voice"], "amy")
        self.assertEqual(cfg["access"], "off")
        runtime = Mock(cfg=cfg)
        self.assertIn("Be concise.\nReply in French.", Live(runtime).prompt)
        self.assertNotIn("Reply in French.", Live(runtime, playback=True).prompt)
        del cfg["prompt"]
        self.assertNotIn(AUTO_LANGUAGE, Live(runtime).prompt)
        self.assertIn("Reply in French.", Live(runtime).prompt)
        del cfg["reply_language"]
        self.assertIn(AUTO_LANGUAGE, Live(runtime).prompt)

    async def test_stale_form_cannot_overwrite_new_access_mode(self):
        data = self.schema({"voice": "tiffany"})
        self.entry.data = {**self.entry.data, "access": "read"}
        result = await self.flow.async_step_init(data)
        self.assertEqual(result["reason"], "settings_changed")
        self.update.assert_not_called()
