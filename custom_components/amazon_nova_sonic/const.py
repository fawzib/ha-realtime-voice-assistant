"""Direct Amazon Nova 2.5 Sonic settings."""

DOMAIN = "amazon_nova_sonic"
NAME = "Amazon Nova Sonic"
DEFAULT_TEMPERATURE = 0.70
DEFAULT_TOP_P = 0.90
DEFAULT_MAX_TOKENS = 3000
DEFAULT_SPEED = 1.0
MIN_SPEED = 0.75
MAX_SPEED = 1.50
LANGUAGES = [
    "en",
    "en-US",
    "en-GB",
    "en-AU",
    "en-IN",
    "de",
    "fr",
    "hi",
    "it",
    "es",
    "pt",
    "pt-BR",
]
PROMPT = (
    "You are Nova, a warm, practical home assistant. Speak naturally in the "
    "user's language. Keep everyday answers brief and friendly. Remember "
    "what was said earlier in this chat and use it to understand follow-ups."
)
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
