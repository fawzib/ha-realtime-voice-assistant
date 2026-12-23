"""Keep the Nova Live route stable across updates and cached browser sessions."""

import asyncio
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import IsolatedAsyncioTestCase
from unittest.mock import AsyncMock, Mock, patch
from urllib.parse import urlsplit

from custom_components import amazon_nova_sonic as nova


class TestPanel(IsolatedAsyncioTestCase):
    async def test_stable_path_with_content_based_cache_key(self):
        hass = Mock(async_add_executor_job=asyncio.to_thread)
        hass.http.async_register_static_paths = AsyncMock()
        hass.config_entries.async_forward_entry_setups = AsyncMock()
        entry = Mock(entry_id="test", data={"voice": "amy"})
        script = Path(self.enterContext(TemporaryDirectory())) / "live.js"
        self.enterContext(patch.object(nova, "PANEL_FILE", script))
        self.enterContext(patch.object(nova, "Runtime"))
        self.enterContext(patch.object(nova.er, "async_get"))
        register = self.enterContext(
            patch.object(nova.panel_custom, "async_register_panel")
        )

        await nova.async_setup(hass, {})
        (route,) = hass.http.async_register_static_paths.await_args.args[0]
        self.assertEqual(route.url_path, "/amazon_nova_sonic/live.js")
        self.assertEqual(route.path, str(script))
        self.assertFalse(route.cache_headers)

        urls = []
        for content in (b"first", b"first", b"other"):
            await asyncio.to_thread(script.write_bytes, content)
            await nova.async_setup_entry(hass, entry)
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
