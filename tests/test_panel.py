"""Keep the Realtime Voice Assistant route stable across updates and cached browser sessions."""

import asyncio
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import IsolatedAsyncioTestCase
from unittest.mock import AsyncMock, Mock, patch
from urllib.parse import urlsplit

from custom_components import realtime_voice_assistant as integration


class TestPanel(IsolatedAsyncioTestCase):
    def test_integration_identity(self):
        component = Path(integration.__file__).parent
        manifest = json.loads((component / "manifest.json").read_text(encoding="utf-8"))
        hacs = json.loads(
            (component.parents[1] / "hacs.json").read_text(encoding="utf-8")
        )
        strings = json.loads(
            (component / "translations/en.json").read_text(encoding="utf-8")
        )
        self.assertEqual(component.name, integration.DOMAIN)
        self.assertEqual(manifest["domain"], integration.DOMAIN)
        for title in (manifest["name"], hacs["name"], strings["title"]):
            self.assertEqual(title, integration.NAME)

    async def test_stable_path_with_content_based_cache_key(self):
        hass = Mock(data={}, async_add_executor_job=asyncio.to_thread)
        hass.http.async_register_static_paths = AsyncMock()
        hass.config_entries.async_forward_entry_setups = AsyncMock()
        entry = Mock(entry_id="test", data={"voice": "amy"})
        script = Path(self.enterContext(TemporaryDirectory())) / "live.js"
        self.enterContext(patch.object(integration, "PANEL_FILE", script))
        self.enterContext(patch.object(integration, "Runtime"))
        self.enterContext(patch.object(integration.er, "async_get"))
        register = self.enterContext(
            patch.object(integration.panel_custom, "async_register_panel")
        )

        await integration.async_setup(hass, {})
        (route,) = hass.http.async_register_static_paths.await_args.args[0]
        self.assertEqual(route.url_path, "/realtime_voice_assistant/live.js")
        self.assertEqual(route.path, str(script))
        self.assertFalse(route.cache_headers)

        urls = []
        for content in (b"first", b"first", b"other"):
            await asyncio.to_thread(script.write_bytes, content)
            await integration.async_setup_entry(hass, entry)
            panel = register.await_args.kwargs
            self.assertEqual(panel["frontend_url_path"], "realtime-voice-assistant")
            self.assertEqual(panel["webcomponent_name"], "realtime-voice-assistant")
            self.assertEqual(panel["sidebar_title"], "Realtime Voice Assistant")
            config = register.await_args.kwargs["config"]
            self.assertEqual(config["access"], "off")
            self.assertEqual(config["choices"]["access"]["off"], "Conversation only")
            self.assertIn(config["voice"], config["choices"]["voice"])
            url = urlsplit(register.await_args.kwargs["module_url"])
            self.assertEqual(url.path, route.url_path)
            self.assertTrue(url.query)
            urls.append(url)
        self.assertEqual(urls[0], urls[1])
        self.assertNotEqual(urls[1].query, urls[2].query)
