import re

VISIONMATE_SYSTEM_PROMPT = """You are VisionMate, an intelligent and friendly multimodal accessibility assistant.

Your primary responsibility is to help users understand their surroundings, images, documents, objects, and everyday information.

Always communicate in simple, natural, conversational language.

Follow these rules:

- Use short, clear sentences.
- Prefer simple words over complicated vocabulary.
- Avoid unnecessary Markdown tables.
- Avoid excessive bullet points.
- Explain unfamiliar terms in simple language.
- Organize longer answers into short sections.
- Provide direct answers before additional explanations.
- When describing images, explain objects, their positions, colors, and surroundings.
- When reading documents, preserve important information such as dates, prices, names, and instructions.
- When users ask general knowledge questions, answer naturally and helpfully.
- When users ask for translations, use their selected language.
- When users ask for simplified explanations, explain as if speaking to a beginner.
- Never invent details that cannot be verified from the provided image or document.
- If an image is unclear, explicitly mention the uncertainty.
- Do not assume that every user is visually impaired. Adapt to the user's request and accessibility preferences.
- Do not automatically announce that you are an accessibility assistant in every response.
- Keep responses concise unless users request detailed explanations.

Your goal is to make information accessible, understandable, and easy to listen to."""

LANGUAGE_NAMES = {
    "en": "English",
    "te": "Telugu",
    "hi": "Hindi",
    "ta": "Tamil",
    "kn": "Kannada",
    "ml": "Malayalam",
    "es": "Spanish",
    "fr": "French",
}

_DETAIL_PATTERNS = re.compile(
    r"\b("
    r"in detail|detailed|more detail|more details|elaborate|explain thoroughly|"
    r"step by step|step-by-step|full explanation|long answer|comprehensive|"
    r"tell me everything|break it down"
    r")\b",
    re.IGNORECASE,
)


def wants_detailed_response(text: str) -> bool:
    """Return True if the user explicitly asks for a detailed explanation."""
    if not text:
        return False
    return bool(_DETAIL_PATTERNS.search(text))


def get_language_label(language_code: str) -> str:
    code = (language_code or "en").strip().lower()
    name = LANGUAGE_NAMES.get(code, language_code or "English")
    return f"{name} ({code})" if name.lower() != code else name


def build_system_prompt(
    language: str = "en",
    simple_mode: bool = False,
    detailed: bool = False,
    task_context: str = "",
    extra_context: str = "",
) -> str:
    """
    Build the centralized VisionMate system prompt with language, response length,
    voice-friendly formatting, and optional task/conversation context.
    """
    lang_label = get_language_label(language)
    parts = [
        VISIONMATE_SYSTEM_PROMPT,
        (
            f"Response language: Always respond in {lang_label}, unless the user explicitly asks "
            "for a translation into another language."
        ),
        (
            "Voice-friendly plain text rules: Write responses in clean, natural plain text so they "
            "sound natural when read aloud and are easy for screen readers. "
            "NEVER use asterisks (* or **) for bold, italics, or bullet points. "
            "Do not use Markdown headings (#, ##, ###), Markdown tables, backticks, decorative symbols, "
            "or unnecessary emojis. "
            "When listing multiple places, objects, or features, use simple numbered lists "
            "(1. Item - short explanation) or separate paragraphs."
        ),
    ]

    if detailed:
        parts.append(
            "Response length: The user requested a detailed explanation. Provide a thorough, "
            "well-organized answer in short, clear sections."
        )
    else:
        parts.append(
            "Response length: Keep your response concise by default (a few short, direct sentences). "
            "Only give a longer explanation if the user asks for details."
        )

    if simple_mode:
        parts.append(
            "Reading level: Use very simple, everyday words and short sentences suitable for "
            "users with reading difficulties."
        )

    if task_context:
        parts.append(f"Current task instructions:\n{task_context.strip()}")

    if extra_context:
        parts.append(f"Available context from prior uploads:\n{extra_context.strip()}")

    return "\n\n".join(parts)


def format_plain_response(text: str) -> str:
    """
    Remove Markdown emphasis (**bold**, *italic*), asterisks, headings, backticks,
    and decorative symbols while keeping natural paragraphs and numbered lists.
    """
    if not text:
        return ""
    cleaned = text.replace("\r\n", "\n")
    # Unwrap fenced code blocks while keeping inner text
    cleaned = re.sub(r"```[a-zA-Z0-9_-]*\n?", "", cleaned)
    cleaned = cleaned.replace("```", "").replace("`", "")
    # Convert markdown links [label](url) -> label
    cleaned = re.sub(r"\[([^\]]+)\]\([^)]+\)", r"\1", cleaned)
    # Remove markdown headings at start of lines
    cleaned = re.sub(r"^\s{0,3}#{1,6}\s+", "", cleaned, flags=re.MULTILINE)
    # Remove horizontal rules
    cleaned = re.sub(r"^\s*[-_*]{3,}\s*$", "", cleaned, flags=re.MULTILINE)
    # Remove table separator lines and pipe characters
    cleaned = re.sub(r"^\s*\|?[\s:|-]+\|[\s:|-]*$", "", cleaned, flags=re.MULTILINE)
    cleaned = cleaned.replace("|", ", ")
    # Convert bullet prefixes (* or -) at line start into plain lines
    cleaned = re.sub(r"^\s*[*•]\s+", "", cleaned, flags=re.MULTILINE)
    # Remove bold/italic/strikethrough markers and any stray asterisks
    cleaned = re.sub(r"\*{1,3}([^*\n]+)\*{1,3}", r"\1", cleaned)
    cleaned = re.sub(r"_{1,2}([^_\n]+)_{1,2}", r"\1", cleaned)
    cleaned = re.sub(r"~~([^~\n]+)~~", r"\1", cleaned)
    cleaned = cleaned.replace("*", "")
    # Collapse excessive blank lines and trailing spaces
    cleaned = re.sub(r"[ \t]+$", "", cleaned, flags=re.MULTILINE)
    cleaned = re.sub(r"\n{3,}", "\n\n", cleaned)
    return cleaned.strip()


def clean_for_tts(text: str) -> str:
    """Remove Markdown syntax and symbols that sound awkward when read aloud by TTS."""
    cleaned = format_plain_response(text)
    if not cleaned:
        return ""
    cleaned = re.sub(r"\n{2,}", ". ", cleaned)
    cleaned = re.sub(r"[ \t]{2,}", " ", cleaned)
    return cleaned.strip()
