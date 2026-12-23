"""Start a direct audio turn and report the transcript to Assist."""

import logging

from homeassistant.components import stt

from .const import LANGUAGES, NAME


async def async_setup_entry(hass, entry, async_add_entities):
    async_add_entities([RealtimeMicrophone(entry)])


class RealtimeMicrophone(stt.SpeechToTextEntity):
    _attr_name = NAME
    supported_languages = LANGUAGES
    supported_formats = [stt.AudioFormats.WAV]
    supported_codecs = [stt.AudioCodecs.PCM]
    supported_bit_rates = [stt.AudioBitRates.BITRATE_16]
    supported_sample_rates = [stt.AudioSampleRates.SAMPLERATE_16000]
    supported_channels = [stt.AudioChannels.CHANNEL_MONO]

    def __init__(self, entry):
        self.runtime = entry.runtime_data
        self._attr_unique_id = entry.entry_id + "_stt"

    async def async_process_audio_stream(self, metadata, stream):
        try:
            text = await self.runtime.listen(stream, metadata.language)
            return stt.SpeechResult(text, stt.SpeechResultState.SUCCESS)
        except Exception as err:
            logging.getLogger(__name__).warning(
                "Transcription failed (%s)", type(err).__name__
            )
            return stt.SpeechResult(None, stt.SpeechResultState.ERROR)
