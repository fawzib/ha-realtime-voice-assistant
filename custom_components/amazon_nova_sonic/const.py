"""Direct Amazon Nova 2.5 Sonic settings."""

DOMAIN = "amazon_nova_sonic"
NAME = "Amazon Nova Sonic"
DEFAULT_TEMPERATURE = 0.70
DEFAULT_TOP_P = 0.90
DEFAULT_MAX_TOKENS = 3000
DEFAULT_SPEED = 1.0
MIN_SPEED = 0.75
MAX_SPEED = 1.50
LANGUAGE_NAMES = {
    "en": "English",
    "en-US": "US English",
    "en-GB": "UK English",
    "en-AU": "Australian English",
    "en-IN": "Indian English",
    "de": "German",
    "fr": "French",
    "hi": "Hindi",
    "it": "Italian",
    "es": "Spanish",
    "pt": "Portuguese",
    "pt-BR": "Brazilian Portuguese",
}
LANGUAGES = list(LANGUAGE_NAMES)
AUTO_LANGUAGE = "Reply in the user's language."
LEGACY_PROMPT = (
    "You are Nova, a warm, practical home assistant. Speak naturally in the "
    "user's language. Keep everyday answers brief and friendly. Remember "
    "what was said earlier in this chat and use it to understand follow-ups."
)
PROMPT = (
    f"You are Nova, a helpful voice assistant for Home Assistant. {AUTO_LANGUAGE} "
    "Answer routine questions in one or two sentences. "
    "Use this conversation to understand follow-ups. If a request is ambiguous, "
    "ask one short question. Be candid when information is unavailable."
)
SPEECH_PROMPT = (
    "Use a warm, conversational tone and a steady pace. Pause briefly between "
    "ideas. Read dates, times, temperatures and units naturally, and say the "
    "digits of codes individually."
)
ACCESS_MODES = {
    "control": "Native Assist control, scripts and scenes",
    "read": "Read-only Assist tools",
    "off": "Conversation only",
}
VOICES = {
    "tiffany": "Tiffany · US English and multilingual",
    "matthew": "Matthew · US English and multilingual",
    "amy": "Amy · UK English",
    "olivia": "Olivia · Australian English",
    "lupe": "Lupe · US Spanish",
    "carlos": "Carlos · US Spanish",
    "florian": "Florian · French",
    "ambre": "Ambre · French",
    "lorenzo": "Lorenzo · Italian",
    "beatrice": "Beatrice · Italian",
    "lennart": "Lennart · German",
    "tina": "Tina · German",
    "kiara": "Kiara · Indian English",
    "arjun": "Arjun · Indian English",
    "carolina": "Carolina · Brazilian Portuguese",
    "leo": "Leo · Brazilian Portuguese",
}


def reply_instruction(cfg):
    """Use the same reply language for typed and spoken conversations."""
    language = LANGUAGE_NAMES.get(cfg.get("reply_language"))
    return f"Reply in {language}." if language else AUTO_LANGUAGE
