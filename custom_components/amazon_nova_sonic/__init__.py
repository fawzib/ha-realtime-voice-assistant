"""Home Assistant integration for Amazon Nova Sonic."""

from hashlib import sha256
from pathlib import Path

from homeassistant.components import frontend, panel_custom
from homeassistant.components.http import StaticPathConfig
from homeassistant.const import Platform
from homeassistant.helpers import entity_registry as er

from .const import ACCESS_MODES, DOMAIN, LEGACY_PROMPT, PROMPT, SPEECH_PROMPT, VOICES
from .realtime import Runtime

PLATFORMS = [Platform.CONVERSATION, Platform.STT, Platform.TTS]


PANEL_FILE = Path(__file__).with_name("live.js")
MODULE = f"/{DOMAIN}/{PANEL_FILE.name}"


async def async_setup(hass, config):
    await hass.http.async_register_static_paths(
        [StaticPathConfig(MODULE, str(PANEL_FILE), False)]
    )
    return True


async def async_migrate_entry(hass, entry):
    """Upgrade the original defaults once, preserving custom instructions."""
    if entry.version != 1:
        return False
    if entry.minor_version < 2:
        data = dict(entry.data)
        if data.get("prompt", LEGACY_PROMPT) == LEGACY_PROMPT:
            data["prompt"] = PROMPT
        if not data.get("speech_prompt"):
            data["speech_prompt"] = SPEECH_PROMPT
        hass.config_entries.async_update_entry(entry, data=data, minor_version=2)
    return True


async def async_setup_entry(hass, entry):
    # Keep the route stable and invalidate cached scripts only when their bytes change.
    script = await hass.async_add_executor_job(PANEL_FILE.read_bytes)
    fingerprint = sha256(script).hexdigest()[:12]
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
        module_url=f"{MODULE}?v={fingerprint}",
        embed_iframe=False,
        require_admin=False,
        config={
            "entry_id": entry.entry_id,
            "voice": entry.data["voice"],
            "access": entry.data.get("access", "off"),
            "choices": {"voice": VOICES, "access": ACCESS_MODES},
            "engines": engines,
        },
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
