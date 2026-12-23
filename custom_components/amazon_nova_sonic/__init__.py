"""Home Assistant integration for Amazon Nova Sonic."""

from pathlib import Path

from homeassistant.components import frontend, panel_custom
from homeassistant.components.http import StaticPathConfig
from homeassistant.const import Platform
from homeassistant.helpers import entity_registry as er

from .const import DOMAIN
from .realtime import Runtime

PLATFORMS = [Platform.CONVERSATION, Platform.STT, Platform.TTS]


MODULE = "/amazon_nova_sonic/live-120.js"


async def async_setup(hass, config):
    await hass.http.async_register_static_paths(
        [StaticPathConfig(MODULE, str(Path(__file__).with_name("live.js")), False)]
    )
    return True


async def async_setup_entry(hass, entry):
    entry.runtime_data = Runtime(hass, entry.data)
    entry.async_on_unload(entry.add_update_listener(_reload))
    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    registry = er.async_get(hass)
    engines = {
        kind: registry.async_get_entity_id(kind, DOMAIN, entry.entry_id + suffix)
        for kind, suffix in (
            ("conversation", "_agent"),
            ("stt", "_stt"),
            ("tts", "_tts"),
        )
    }
    await panel_custom.async_register_panel(
        hass,
        frontend_url_path="nova-live",
        webcomponent_name="amazon-nova-live",
        sidebar_title="Nova Live",
        sidebar_icon="mdi:waveform",
        module_url=MODULE,
        embed_iframe=False,
        require_admin=False,
        config={"voice": entry.data["voice"], "engines": engines},
    )
    return True


async def _reload(hass, entry):
    await hass.config_entries.async_reload(entry.entry_id)


async def async_unload_entry(hass, entry):
    if await hass.config_entries.async_unload_platforms(entry, PLATFORMS):
        frontend.async_remove_panel(hass, "nova-live")
        await entry.runtime_data.close()
        return True
    return False
