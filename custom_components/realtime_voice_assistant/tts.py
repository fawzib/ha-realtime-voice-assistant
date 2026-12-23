"""Play the answer from the same turn, with isolated standalone synthesis."""

from uuid import uuid4

from homeassistant.components import tts

from .const import LANGUAGES, NAME, TURN_OPTION
from .realtime import TURN


async def async_setup_entry(hass, entry, async_add_entities):
    async_add_entities([RealtimeVoice(entry)])


class RealtimeVoice(tts.TextToSpeechEntity):
    _attr_name = NAME
    _attr_default_language = "en"
    _attr_supported_languages = LANGUAGES
    _attr_supported_options = [tts.ATTR_PREFERRED_FORMAT]

    def __init__(self, entry):
        self.runtime = entry.runtime_data
        self._attr_unique_id = entry.entry_id + "_tts"

    @property
    def default_options(self):
        live = self.runtime.live()
        nonce = uuid4().hex
        TURN.set((live, nonce))
        return {TURN_OPTION: nonce, tts.ATTR_PREFERRED_FORMAT: "wav"}

    async def async_stream_tts_audio(self, request):
        return tts.TTSAudioResponse("wav", self.runtime.playback(request))
