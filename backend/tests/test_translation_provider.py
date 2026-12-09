from unittest.mock import Mock

import pytest
import requests

from app.ai import translation_provider
from app.ai.translation_provider import LibreTranslateProvider, NLLBProvider
from app.config import settings
from app.utils.errors import AppError


LANGUAGES = [
    {"code": "en", "targets": ["ml", "hi"]},
    {"code": "ml", "targets": ["en"]},
    {"code": "hi", "targets": ["en"]},
]


def _response(status_code, body):
    response = Mock()
    response.status_code = status_code
    response.json.return_value = body
    response.text = str(body)
    return response


@pytest.mark.parametrize(
    ("source", "target", "text", "translation"),
    [
        ("en", "ml", "Hello", "നമസ്കാരം"),
        ("ml", "en", "നമസ്കാരം", "Hello"),
        ("en", "hi", "Hello", "नमस्ते"),
    ],
)
def test_libretranslate_language_pairs(monkeypatch, source, target, text, translation):
    monkeypatch.setattr(settings, "libretranslate_url", "http://127.0.0.1:5000")
    request = Mock(side_effect=[
        _response(200, LANGUAGES),
        _response(200, {"translatedText": [translation]}),
    ])
    monkeypatch.setattr(requests, "request", request)

    result = LibreTranslateProvider().translate_batch([text], source, target)

    assert result == [translation]
    assert request.call_args_list[0].args == ("GET", "http://127.0.0.1:5000/languages")
    translate_call = request.call_args_list[1]
    assert translate_call.args == ("POST", "http://127.0.0.1:5000/translate")
    assert translate_call.kwargs["json"] == {"q": [text], "source": source, "target": target, "format": "text"}


def test_empty_input_does_not_contact_server(monkeypatch):
    request = Mock(side_effect=AssertionError("unexpected network request"))
    monkeypatch.setattr(requests, "request", request)

    assert LibreTranslateProvider().translate_batch(["", "  "], "en", "ml") == ["", "  "]
    assert request.call_count == 0


def test_unsupported_language_is_reported_without_request(monkeypatch):
    request = Mock(side_effect=AssertionError("unexpected network request"))
    monkeypatch.setattr(requests, "request", request)

    with pytest.raises(AppError, match="Unsupported target language") as exc:
        LibreTranslateProvider().translate_batch(["Hello"], "en", "xx")

    assert exc.value.status_code == 422
    assert request.call_count == 0


def test_tamil_is_mapped_to_nllb_language_token():
    assert NLLBProvider.CODES["ta"] == "tam_Taml"


def test_tamil_without_libretranslate_model_uses_local_nllb_fallback(monkeypatch):
    monkeypatch.setattr(
        requests, "request", Mock(return_value=_response(200, [{"code": "en", "targets": ["hi"]}])))
    fallback = Mock()
    fallback.translate_batch.return_value = ["வணக்கம்"]
    monkeypatch.setattr(translation_provider, "get_translation_provider", lambda *_: fallback)

    result = LibreTranslateProvider().translate_batch(["Hello"], "en", "ta")

    assert result == ["வணக்கம்"]
    fallback.translate_batch.assert_called_once_with(["Hello"], "en", "ta")


def test_unsupported_libretranslate_pair_uses_local_nllb_fallback(monkeypatch):
    languages = [
        {"code": "en", "targets": ["ml"]},
        {"code": "ml", "targets": ["en"]},
        {"code": "hi", "targets": ["en"]},
    ]
    monkeypatch.setattr(requests, "request", Mock(return_value=_response(200, languages)))
    fallback = Mock()
    fallback.translate_batch.return_value = ["नमस्ते"]
    monkeypatch.setattr(translation_provider, "get_translation_provider", lambda *_: fallback)

    result = LibreTranslateProvider().translate_batch(["Hello"], "en", "hi")

    assert result == ["नमस्ते"]
    fallback.translate_batch.assert_called_once_with(["Hello"], "en", "hi")


def test_missing_libretranslate_pair_uses_local_nllb_fallback(monkeypatch):
    monkeypatch.setattr(
        requests, "request", Mock(return_value=_response(200, [{"code": "en", "targets": ["hi"]}])))
    fallback = Mock()
    fallback.translate_batch.return_value = ["Hello"]
    monkeypatch.setattr(translation_provider, "get_translation_provider", lambda *_: fallback)

    result = LibreTranslateProvider().translate_batch(["നമസ്കാരം"], "ml", "en")

    assert result == ["Hello"]
    fallback.translate_batch.assert_called_once_with(["നമസ്കാരം"], "ml", "en")


def test_unavailable_server_is_reported(monkeypatch):
    monkeypatch.setattr(
        requests, "request", Mock(side_effect=requests.ConnectionError("connection refused")))

    with pytest.raises(AppError, match="Cannot connect to LibreTranslate") as exc:
        LibreTranslateProvider().translate_batch(["Hello"], "en", "ml")

    assert exc.value.status_code == 503


def test_translation_timeout_is_reported(monkeypatch):
    request = Mock(side_effect=[
        _response(200, LANGUAGES),
        requests.Timeout("read timed out"),
    ])
    monkeypatch.setattr(requests, "request", request)

    with pytest.raises(AppError, match="request timed out") as exc:
        LibreTranslateProvider().translate_batch(["Hello"], "en", "ml")

    assert exc.value.status_code == 504


def test_translation_rate_limit_is_reported(monkeypatch):
    request = Mock(side_effect=[
        _response(200, LANGUAGES),
        _response(429, {"error": "Slow down"}),
    ])
    monkeypatch.setattr(requests, "request", request)

    with pytest.raises(AppError, match="rate limit reached") as exc:
        LibreTranslateProvider().translate_batch(["Hello"], "en", "ml")

    assert exc.value.status_code == 429
