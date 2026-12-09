"""Modular translation providers. Add a new provider by subclassing TranslationProvider."""
from __future__ import annotations

import logging
import time
from abc import ABC, abstractmethod
from typing import Any, Callable, Optional

import requests

from app.config import settings
from app.utils.errors import AppError
from app.utils.languages import LANGUAGE_CODES

log = logging.getLogger(__name__)


class TranslationProvider(ABC):
    name = "base"

    @abstractmethod
    def translate_batch(self, texts: list[str], source: Optional[str], target: str) -> list[str]:
        """Translate non-empty texts. `source=None` means auto-detect."""


class GoogleFreeProvider(TranslationProvider):
    """No API key. Uses deep-translator's Google Translate web endpoint (fine for development).

    The endpoint is unofficial and rate-limited, so requests are paced (GOOGLE_FREE_DELAY seconds apart)
    and each line is retried with exponential backoff when Google answers with a rate-limit error.
    """

    name = "google_free"

    def translate_batch(self, texts: list[str], source: Optional[str], target: str) -> list[str]:
        try:
            from deep_translator import GoogleTranslator
        except ImportError as e:  # pragma: no cover
            raise AppError("deep-translator is not installed. Run: pip install -r requirements.txt", 500) from e
        tr = GoogleTranslator(source=source or "auto", target=target)
        out: list[str] = []
        for text in texts:
            out.append(self._one(tr, text))
            time.sleep(settings.google_free_delay)
        return out

    @staticmethod
    def _one(tr, text: str) -> str:
        delay = 2.0
        for attempt in range(6):
            try:
                return tr.translate(text) or text
            except Exception as e:  # noqa: BLE001
                msg = str(e).lower()
                limited = any(k in msg for k in ("429", "too many", "rate", "blocked", "quota"))
                if attempt == 5 or not limited:
                    if limited:
                        raise AppError(
                            "Google (free) is rate-limiting translation requests. Wait a few minutes and retry, "
                            "or set TRANSLATION_PROVIDER=google_cloud / libretranslate / nllb in backend/.env.", 429) from e
                    raise
                log.warning("Google free rate-limited; sleeping %.0fs (attempt %d)", delay, attempt + 1)
                time.sleep(delay)
                delay = min(delay * 2, 30)
        return text


class GoogleCloudProvider(TranslationProvider):
    """Official Google Cloud Translation API v2 (Basic). Needs GOOGLE_TRANSLATE_API_KEY."""

    name = "google_cloud"
    URL = "https://translation.googleapis.com/language/translate/v2"

    def translate_batch(self, texts: list[str], source: Optional[str], target: str) -> list[str]:
        if not settings.google_api_key:
            raise AppError("GOOGLE_TRANSLATE_API_KEY is not set", 500)
        payload = {"q": texts, "target": target, "format": "text"}
        if source:
            payload["source"] = source
        r = requests.post(self.URL, params={"key": settings.google_api_key}, json=payload, timeout=60)
        if r.status_code != 200:
            raise RuntimeError(f"Google Translate error {r.status_code}: {r.text[:200]}")
        return [t["translatedText"] for t in r.json()["data"]["translations"]]


class LibreTranslateProvider(TranslationProvider):
    name = "libretranslate"
    LANGUAGES_TIMEOUT_SECONDS = 10
    TRANSLATE_TIMEOUT_SECONDS = 120

    def translate_batch(self, texts: list[str], source: Optional[str], target: str) -> list[str]:
        translated = list(texts)
        pending = [(index, text) for index, text in enumerate(texts) if text.strip()]
        if not pending:
            return translated

        supported_codes = ", ".join(sorted(LANGUAGE_CODES))
        if target not in LANGUAGE_CODES:
            raise AppError(f"Unsupported target language '{target}'. Supported languages: {supported_codes}.", 422)
        if source is not None and source not in LANGUAGE_CODES:
            raise AppError(f"Unsupported source language '{source}'. Supported languages: {supported_codes}.", 422)
        if source == target:
            return translated

        base_url = settings.libretranslate_url.rstrip("/")
        language_data = self._request_json(
            "GET", f"{base_url}/languages", timeout=self.LANGUAGES_TIMEOUT_SECONDS)
        if not isinstance(language_data, list) or not all(isinstance(item, dict) for item in language_data):
            raise AppError("LibreTranslate returned an invalid language list.", 502)

        languages = {item.get("code"): item for item in language_data if isinstance(item.get("code"), str)}
        if target not in languages:
            return self._translate_with_nllb(pending, translated, source, target)
        if source is not None:
            source_language = languages.get(source)
            if source_language is None:
                return self._translate_with_nllb(pending, translated, source, target)
            targets = source_language.get("targets")
            if not isinstance(targets, list):
                raise AppError(f"LibreTranslate returned an invalid language-pair list for '{source}'.", 502)
            if target not in targets:
                return self._translate_with_nllb(pending, translated, source, target)

        payload = {
            "q": [text for _, text in pending],
            "source": source or "auto",
            "target": target,
            "format": "text",
        }
        if settings.libretranslate_api_key:
            payload["api_key"] = settings.libretranslate_api_key
        data = self._request_json(
            "POST", f"{base_url}/translate", json=payload, timeout=self.TRANSLATE_TIMEOUT_SECONDS)
        if not isinstance(data, dict) or "translatedText" not in data:
            raise AppError("LibreTranslate returned an invalid translation response.", 502)
        output = data["translatedText"]
        if isinstance(output, str):
            output = [output]
        if not isinstance(output, list) or len(output) != len(pending) or not all(
            isinstance(text, str) for text in output
        ):
            raise AppError("LibreTranslate returned an unexpected number of translations.", 502)

        for (index, _), text in zip(pending, output):
            translated[index] = text
        return translated

    @staticmethod
    def _translate_with_nllb(
        pending: list[tuple[int, str]],
        translated: list[str],
        source: Optional[str],
        target: str,
    ) -> list[str]:
        log.info(
            "LibreTranslate has no model for %s to %s; using the local NLLB fallback",
            source or "auto-detected language",
            target,
        )
        fallback = get_translation_provider("nllb").translate_batch(
            [text for _, text in pending], source, target)
        if not isinstance(fallback, list) or len(fallback) != len(pending) or not all(
            isinstance(text, str) for text in fallback
        ):
            raise AppError("NLLB returned an unexpected number of translations.", 502)
        for (index, _), text in zip(pending, fallback):
            translated[index] = text
        return translated

    @staticmethod
    def _request_json(method: str, url: str, **kwargs: Any) -> Any:
        try:
            response = requests.request(method, url, **kwargs)
        except requests.Timeout as e:
            raise AppError(
                "LibreTranslate request timed out. Check that the local server is running and responsive.", 504
            ) from e
        except requests.ConnectionError as e:
            raise AppError(
                f"Cannot connect to LibreTranslate at {settings.libretranslate_url}. "
                "Start the local LibreTranslate server and try again.", 503) from e
        except requests.RequestException as e:
            raise AppError(f"LibreTranslate request failed: {e}", 502) from e

        if response.status_code != 200:
            detail = ""
            try:
                body = response.json()
                error = body.get("error") if isinstance(body, dict) else None
                detail = str(error) if error else ""
            except ValueError:
                detail = ""
            if not detail:
                detail = response.text[:200]

            if response.status_code == 429 or (
                response.status_code == 403 and any(word in detail.lower() for word in ("limit", "slow down", "ban"))
            ):
                raise AppError(f"LibreTranslate rate limit reached: {detail or 'please wait and retry.'}", 429)
            if response.status_code == 400:
                raise AppError(
                    f"LibreTranslate rejected the language pair or request: {detail or 'check supported languages.'}",
                    422,
                )
            if response.status_code >= 500:
                raise AppError(f"LibreTranslate server error ({response.status_code}): {detail}", 502)
            raise AppError(f"LibreTranslate request failed ({response.status_code}): {detail}", response.status_code)

        try:
            return response.json()
        except ValueError as e:
            raise AppError("LibreTranslate returned an invalid JSON response.", 502) from e


class NLLBProvider(TranslationProvider):
    """Offline multilingual model (Meta NLLB-200)."""

    name = "nllb"
    CODES = {
        "kn": "kan_Knda", "ml": "mal_Mlym", "ta": "tam_Taml",
        "en": "eng_Latn", "hi": "hin_Deva", "es": "spa_Latn", "fr": "fra_Latn",
    }

    def __init__(self) -> None:
        self._tok = None
        self._model = None

    def _load(self):
        if self._model is None:
            try:
                from transformers import AutoModelForSeq2SeqLM, AutoTokenizer
            except ImportError as e:
                raise AppError("NLLB needs: pip install transformers torch sentencepiece", 500) from e
            self._tok = AutoTokenizer.from_pretrained(settings.nllb_model)
            self._model = AutoModelForSeq2SeqLM.from_pretrained(settings.nllb_model)

    def translate_batch(self, texts, source, target):
        self._load()
        if self._tok is None or self._model is None:
            raise AppError("NLLB model could not be initialized.", 500)
        if target not in self.CODES or (source and source not in self.CODES):
            raise AppError("NLLB provider does not support this language pair", 400)
        self._tok.src_lang = self.CODES.get(source or "en", "eng_Latn")
        enc = self._tok(texts, return_tensors="pt", padding=True, truncation=True, max_length=256)
        gen = self._model.generate(
            **enc, forced_bos_token_id=self._tok.convert_tokens_to_ids(self.CODES[target]), max_length=256)
        return self._tok.batch_decode(gen, skip_special_tokens=True)


_PROVIDERS: dict[str, Callable[[], TranslationProvider]] = {
    "google_free": GoogleFreeProvider,
    "google_cloud": GoogleCloudProvider,
    "libretranslate": LibreTranslateProvider,
    "nllb": NLLBProvider,
}
_instances: dict[str, TranslationProvider] = {}


def get_translation_provider(name: Optional[str] = None) -> TranslationProvider:
    name = (name or settings.translation_provider).lower()
    if name not in _PROVIDERS:
        raise AppError(f"Unknown TRANSLATION_PROVIDER '{name}'. Options: {', '.join(_PROVIDERS)}", 500)
    if name not in _instances:
        _instances[name] = _PROVIDERS[name]()
    return _instances[name]


def with_retries(fn: Callable[[], list[str]], attempts: int = 3) -> list[str]:
    delay = 1.0
    for i in range(attempts):
        try:
            return fn()
        except AppError:
            raise
        except Exception as e:  # network / provider errors
            if i == attempts - 1:
                raise AppError(f"Translation failed: {e}", 502) from e
            log.warning("Translation attempt %d failed: %s", i + 1, e)
            time.sleep(delay)
            delay *= 2
    return []
