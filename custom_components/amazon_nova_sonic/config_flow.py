"""Setup and editing without returning stored keys to the browser."""

import re

import probatio as vol
from homeassistant import config_entries
from homeassistant.core import callback
from homeassistant.helpers import selector as sel

from .const import DOMAIN, NAME, PROMPT, VOICES


def schema(previous):
    field = vol.Optional if previous else vol.Required
    return vol.Schema(
        {
            field(vol.Secret("api_keys")): sel.TextSelector(
                sel.TextSelectorConfig(type=sel.TextSelectorType.PASSWORD)
            ),
            vol.Required(
                "voice", default=previous.get("voice", "tiffany")
            ): sel.SelectSelector(
                sel.SelectSelectorConfig(
                    mode=sel.SelectSelectorMode.DROPDOWN,
                    options=[
                        {"value": key, "label": label} for key, label in VOICES.items()
                    ],
                )
            ),
            vol.Required(
                "prompt", default=previous.get("prompt", PROMPT)
            ): sel.TextSelector(sel.TextSelectorConfig(multiline=True)),
            vol.Required(
                "access", default=previous.get("access", "off")
            ): sel.SelectSelector(
                sel.SelectSelectorConfig(
                    mode=sel.SelectSelectorMode.DROPDOWN,
                    options=[
                        {
                            "value": "control",
                            "label": "Native Assist control, scripts and scenes",
                        },
                        {"value": "read", "label": "Read-only Assist tools"},
                        {"value": "off", "label": "Conversation only"},
                    ],
                )
            ),
        }
    )


def parse(data, previous):
    values = dict(data)
    raw = values.pop("api_keys", "").strip()
    keys = (
        list(dict.fromkeys(k for k in re.split(r"[,\s]+", raw) if k))
        if raw
        else previous.get("api_keys", [])
    )
    if not keys or any(
        len(k) < 12 or len(k) > 512 or not k.isascii() or not k.isprintable()
        for k in keys
    ):
        return None
    values["api_keys"] = keys
    return values


class Flow(config_entries.ConfigFlow, domain=DOMAIN):
    VERSION = 1

    async def async_step_user(self, user_input=None):
        if self._async_current_entries():
            return self.async_abort(reason="single_instance_allowed")
        if user_input and (data := parse(user_input, {})):
            return self.async_create_entry(title=NAME, data=data)
        return self.async_show_form(
            step_id="user",
            data_schema=schema({}),
            errors={"api_keys": "invalid"} if user_input else {},
        )

    @staticmethod
    @callback
    def async_get_options_flow(config_entry):
        return Options()


class Options(config_entries.OptionsFlow):
    async def async_step_init(self, user_input=None):
        entry = self.config_entry
        if user_input and (data := parse(user_input, entry.data)):
            self.hass.config_entries.async_update_entry(entry, data=data)
            return self.async_create_entry(title="", data={})
        return self.async_show_form(
            step_id="init",
            data_schema=schema(entry.data),
            description_placeholders={"count": str(len(entry.data["api_keys"]))},
            errors={"api_keys": "invalid"} if user_input else {},
        )
