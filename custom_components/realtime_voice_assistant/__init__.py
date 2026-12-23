"""Home Assistant integration for Realtime Voice Assistant."""

import asyncio
from hashlib import sha256
from pathlib import Path

import probatio as vol
from homeassistant.components import frontend, panel_custom, websocket_api
from homeassistant.components.http import StaticPathConfig
from homeassistant.const import Platform
from homeassistant.helpers import chat_session
from homeassistant.helpers import entity_registry as er

from .const import ACCESS_MODES, DOMAIN, NAME, VOICES
from .realtime import Runtime

PLATFORMS = [Platform.CONVERSATION, Platform.STT, Platform.TTS]


PANEL_FILE = Path(__file__).with_name("live.js")
PANEL_PATH = DOMAIN.replace("_", "-")
MODULE = f"/{DOMAIN}/{PANEL_FILE.name}"


async def async_setup(hass, config):
    websocket_api.async_register_command(hass, hold_chat)
    await hass.http.async_register_static_paths(
        [StaticPathConfig(MODULE, str(PANEL_FILE), False)]
    )
    return True


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/hold_chat",
        vol.Required("entry_id"): str,
        vol.Required("conversation_id"): str,
    }
)
@websocket_api.async_response
async def hold_chat(hass, connection, msg):
    """Keep an existing Assist session in use until the sidebar releases it."""
    entry = hass.config_entries.async_get_entry(msg["entry_id"])
    runtime = getattr(entry, "runtime_data", None)
    cid = msg["conversation_id"]
    session = hass.data.get(chat_session.DATA_CHAT_SESSION, {}).get(cid)
    if (
        not entry
        or entry.domain != DOMAIN
        or not runtime
        or not session
        or id(session) not in runtime.chats
    ):
        connection.send_error(msg["id"], websocket_api.ERR_NOT_FOUND, "Chat not found")
        return

    # Core checks ownership and protects the session from its idle cleanup.
    with chat_session.async_get_chat_session(
        hass, cid, context=connection.context(msg)
    ):
        released = asyncio.Event()
        connection.subscriptions[msg["id"]] = released.set
        async with runtime.hold_panel(session):
            try:
                connection.send_result(msg["id"])
                await released.wait()
            finally:
                connection.subscriptions.pop(msg["id"], None)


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
        frontend_url_path=PANEL_PATH,
        webcomponent_name=PANEL_PATH,
        sidebar_title=NAME,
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
        frontend.async_remove_panel(hass, PANEL_PATH)
        await entry.runtime_data.close()
        return True
    return False
