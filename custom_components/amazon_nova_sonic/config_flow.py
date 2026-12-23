"""Setup and editing without returning stored keys to the browser."""

import math
import re

import probatio as vol
from homeassistant import config_entries
from homeassistant.core import callback
from homeassistant.helpers import selector as sel

from .const import (
    DEFAULT_MAX_TOKENS,
    DEFAULT_SPEED,
    DEFAULT_TEMPERATURE,
    DEFAULT_TOP_P,
    DOMAIN,
    LANGUAGE_NAMES,
    MAX_SPEED,
    MIN_SPEED,
    NAME,
    PROMPT,
    SPEECH_PROMPT,
    VOICES,
)


def slider(low, high, step, unit=None):
    config = sel.NumberSelectorConfig(
        min=low, max=high, step=step, mode=sel.NumberSelectorMode.SLIDER
    )
    if unit:
        config["unit_of_measurement"] = unit
    return sel.NumberSelector(config)


def key_fields():
    return {
        vol.Required(vol.Secret("api_keys")): sel.TextSelector(
            sel.TextSelectorConfig(
                type=sel.TextSelectorType.PASSWORD, autocomplete="new-password"
            )
        )
    }


def schema(previous):
    return vol.Schema(
        {
            **({} if previous else key_fields()),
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
                "reply_language", default=previous.get("reply_language", "auto")
            ): sel.SelectSelector(
                sel.SelectSelectorConfig(
                    mode=sel.SelectSelectorMode.DROPDOWN,
                    options=[
                        {"value": "auto", "label": "Match the user’s language"},
                        *[
                            {"value": code, "label": name}
                            for code, name in LANGUAGE_NAMES.items()
                        ],
                    ],
                )
            ),
            vol.Required("speed", default=previous.get("speed", DEFAULT_SPEED)): slider(
                MIN_SPEED, MAX_SPEED, 0.05, "×"
            ),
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
            vol.Required(
                "temperature", default=previous.get("temperature", DEFAULT_TEMPERATURE)
            ): slider(0, 1, 0.01),
            vol.Required("top_p", default=previous.get("top_p", DEFAULT_TOP_P)): slider(
                0, 1, 0.01
            ),
            vol.Required(
                "max_tokens", default=previous.get("max_tokens", DEFAULT_MAX_TOKENS)
            ): slider(1, 4096, 1),
            vol.Optional(
                "prompt",
                description={"suggested_value": previous.get("prompt", PROMPT)},
            ): sel.TextSelector(sel.TextSelectorConfig(multiline=True)),
            vol.Optional(
                "speech_prompt",
                description={
                    "suggested_value": previous.get("speech_prompt", SPEECH_PROMPT)
                },
            ): sel.TextSelector(sel.TextSelectorConfig(multiline=True)),
            **(
                {vol.Optional("replace_keys", default=False): sel.BooleanSelector()}
                if previous
                else {}
            ),
        }
    )


def parse(data, previous):
    values = dict(data)
    values.pop("replace_keys", None)
    raw = values.pop("api_keys", "")
    keys = (
        previous["api_keys"]
        if previous
        else list(dict.fromkeys(k for k in re.split(r"[,\s]+", raw) if k))
    )
    if not keys or any(
        len(k) < 12 or len(k) > 512 or not k.isascii() or not k.isprintable()
        for k in keys
    ):
        return None
    values["api_keys"] = keys
    for name in ("prompt", "speech_prompt"):
        values[name] = (values.get(name) or "").strip()
    for name in ("speed", "temperature", "top_p", "max_tokens"):
        if not math.isfinite(values[name]):
            raise ValueError(name)
    if not float(values["max_tokens"]).is_integer():
        raise ValueError("max_tokens")
    values["max_tokens"] = int(values["max_tokens"])
    return values


class Flow(config_entries.ConfigFlow, domain=DOMAIN):
    VERSION = 1
    MINOR_VERSION = 2

    async def async_step_user(self, user_input=None):
        if self._async_current_entries():
            return self.async_abort(reason="single_instance_allowed")
        errors = {}
        if user_input:
            try:
                if data := parse(user_input, {}):
                    return self.async_create_entry(title=NAME, data=data)
                errors["api_keys"] = "invalid"
            except ValueError as err:
                errors[str(err)] = "invalid_number"
        return self.async_show_form(
            step_id="user",
            data_schema=schema({}),
            errors=errors,
        )

    @staticmethod
    @callback
    def async_get_options_flow(config_entry):
        return Options()


class Options(config_entries.OptionsFlow):
    _pending = None
    _original = None

    def _save(self, data):
        if self.config_entry.data != self._original:
            return self.async_abort(reason="settings_changed")
        self.hass.config_entries.async_update_entry(self.config_entry, data=data)
        return self.async_create_entry(title="", data={})

    async def async_step_init(self, user_input=None):
        entry = self.config_entry
        if self._original is None:
            self._original = entry.data
        errors = {}
        if user_input:
            try:
                data = parse(user_input, entry.data)
            except ValueError as err:
                errors[str(err)] = "invalid_number"
            else:
                if data and user_input.get("replace_keys"):
                    data.pop("api_keys")
                    self._pending = data
                    return await self.async_step_keys()
                if data:
                    return self._save(data)
                errors["base"] = "invalid"
        return self.async_show_form(
            step_id="init",
            data_schema=schema({**entry.data, **(user_input or {})}),
            description_placeholders={"count": str(len(entry.data["api_keys"]))},
            errors=errors,
        )

    async def async_step_keys(self, user_input=None):
        """Only request credentials after the user explicitly chooses to replace them."""
        if self._pending is None:
            return await self.async_step_init()
        if user_input and (data := parse({**self._pending, **user_input}, {})):
            self._pending = None
            return self._save(data)
        return self.async_show_form(
            step_id="keys",
            data_schema=vol.Schema(key_fields()),
            errors={"api_keys": "invalid"} if user_input is not None else {},
        )
