"""Realtime Voice Assistant and Home Assistant's chat log."""

import logging
from contextlib import aclosing

from homeassistant.components import conversation
from homeassistant.const import MATCH_ALL
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import llm

from .const import DOMAIN, NAME, reply_instruction
from .devices import invoke

LOG = logging.getLogger(__name__)


async def async_setup_entry(hass, entry, async_add_entities):
    agent = RealtimeVoiceAgent(entry)
    entry.runtime_data.agent = agent
    async_add_entities([agent])


class RealtimeVoiceAgent(conversation.ConversationEntity):
    _attr_name = NAME
    _attr_should_poll = False
    _attr_supports_streaming = True

    def __init__(self, entry):
        self.runtime = entry.runtime_data
        self._attr_unique_id = entry.entry_id + "_agent"
        self._attr_supported_features = (
            conversation.ConversationEntityFeature.CONTROL
            if self.runtime.cfg["access"] == "control"
            else 0
        )

    @property
    def supported_languages(self):
        return MATCH_ALL

    async def _async_handle_message(self, user_input, chat_log):
        cfg = self.runtime.cfg
        api = llm.LLM_API_ASSIST if cfg["access"] != "off" else None
        try:
            await chat_log.async_provide_llm_data(
                user_input.as_llm_context(DOMAIN),
                api,
                reply_instruction(cfg),
                user_input.extra_system_prompt,
            )

            async def tool(event):
                return await invoke(event, user_input, chat_log, cfg["access"])

            async with aclosing(
                self.runtime.stream(user_input, chat_log, tool)
            ) as stream:
                async for _ in chat_log.async_add_delta_content_stream(
                    user_input.agent_id, stream
                ):
                    pass
        except conversation.ConverseError as err:
            return err.as_conversation_result()
        except Exception as err:
            LOG.warning("Conversation failed (%s)", type(err).__name__)
            raise HomeAssistantError(
                f"{NAME} could not complete this turn. Check the integration log."
            ) from None
        return conversation.async_get_result_from_chat_log(user_input, chat_log)
