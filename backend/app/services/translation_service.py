from __future__ import annotations

from typing import Callable, Optional

from app.ai.translation_provider import TranslationProvider, get_translation_provider, with_retries
from app.utils.errors import JobCancelled
from app.utils.languages import LANGUAGE_CODES

BATCH_SIZE = 20


def translate_texts(
    texts: list[str],
    source: Optional[str],
    target: str,
    on_progress: Callable[[float], None] = lambda f: None,
    is_cancelled: Callable[[], bool] = lambda: False,
    provider: Optional[TranslationProvider] = None,
) -> list[str]:
    """Translate in batches. Returns a list aligned with `texts`."""
    if source == target:
        on_progress(1.0)
        return list(texts)
    provider = provider or get_translation_provider()
    src = source if source in LANGUAGE_CODES else None
    result = list(texts)
    idxs = [i for i, t in enumerate(texts) if t.strip()]
    for start in range(0, len(idxs), BATCH_SIZE):
        if is_cancelled():
            raise JobCancelled()
        chunk = idxs[start:start + BATCH_SIZE]
        batch = [texts[i] for i in chunk]
        out = with_retries(lambda: provider.translate_batch(batch, src, target))
        for i, o in zip(chunk, out):
            result[i] = o
        on_progress(min(1.0, (start + len(chunk)) / max(1, len(idxs))))
    on_progress(1.0)
    return result
