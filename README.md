# LiveSub AI — AI Multilingual Subtitle Generator

Upload a video or audio file → FFmpeg extracts/prepares the audio → **faster-whisper** transcribes it
(auto language detection) → a translation provider translates every segment → subtitles play in a
synchronized player, can be edited, and exported as **SRT / VTT / JSON**.

Audio-only projects accept MP3, WAV, M4A, AAC, FLAC, OGG, and Opus files. Video projects continue to
accept MP4, WebM, MOV, and MKV.

Languages: Kannada `kn`, Malayalam `ml`, Tamil `ta`, English `en`, Hindi `hi`, Spanish `es`, French `fr`.

```
frontend/  React 18 + Vite + TypeScript + Tailwind + Framer Motion + Zustand + React Router
backend/   FastAPI + SQLite + FFmpeg + faster-whisper + pluggable translation providers
```

## 1. Prerequisites
- Node.js 18+ and npm
- Python 3.10+ (3.11 recommended)
- **FFmpeg** (and `ffprobe`) on your PATH — `ffmpeg -version` must work
  - Windows: `winget install Gyan.FFmpeg` · macOS: `brew install ffmpeg` · Ubuntu: `sudo apt install ffmpeg`

## 2. Run the backend
Set up the backend environment from the repository root:
```powershell
Set-Location backend
py -3.12 -m venv venv
.\venv\Scripts\python.exe -m pip install -r requirements.txt
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
```

In a separate PowerShell terminal, from the repository root, install and start free local LibreTranslate:
```powershell
py -3.12 -m venv libretranslate-venv
.\libretranslate-venv\Scripts\python.exe -m pip install --upgrade pip
.\libretranslate-venv\Scripts\python.exe -m pip install libretranslate
$env:PYTHONUTF8 = "1"
.\libretranslate-venv\Scripts\libretranslate.exe --host 127.0.0.1 --port 5000 --load-only en,hi
```
LibreTranslate's Argos catalog includes English-Hindi models but not Kannada or Malayalam. The backend uses
LibreTranslate for installed pairs and its existing local NLLB provider for missing pairs. To enable that
fallback, install CPU PyTorch and the NLLB Python packages in the backend environment:
```powershell
.\backend\venv\Scripts\python.exe -m pip install transformers sentencepiece
.\backend\venv\Scripts\python.exe -m pip install torch --index-url https://download.pytorch.org/whl/cpu
```
The first LibreTranslate and NLLB use downloads language models (NLLB is several GB); keep the server running.
The backend uses `TRANSLATION_PROVIDER=libretranslate` and
`LIBRETRANSLATE_URL=http://127.0.0.1:5000` from `backend/.env`; local LibreTranslate does not need an API key.

Back in the backend terminal, start the API:
```powershell
.\venv\Scripts\python.exe -m uvicorn app.main:app --reload
```
API docs: http://localhost:8000/docs · health: http://localhost:8000/health

The first job downloads the Whisper model (`small` ≈ 480 MB) into `storage/models`.

## 3. Run the frontend
```bash
cd frontend
npm install
cp .env.example .env              # VITE_API_URL=http://localhost:8000
npm run dev
```
Open http://localhost:5173. The API URL can also be changed at runtime in **Settings**.

## 4. Android live subtitles and overlay
The native Android companion in `mobile/android` listens to the microphone, sends five-second
audio chunks to the backend for transcription and translation, and displays translated captions
in a movable overlay above other apps. Caption delay depends on the Whisper model, machine, and
translation provider; this is chunked recognition rather than word-by-word streaming.

1. Open `mobile/android` in Android Studio (JDK 17 and Android SDK 35 are required), sync Gradle,
   and run the `app` configuration on an Android 8.0+ device or emulator.
2. Set the backend URL in the app. The Android emulator can use `http://10.0.2.2:8000`. For a
   physical phone, use the computer's private LAN address and start the backend with
   `.\venv\Scripts\python.exe -m uvicorn app.main:app --host 0.0.0.0 --port 8000`; allow that
   port through the computer's firewall and keep both devices on the same trusted network.
3. Choose the spoken language (or auto-detect) and subtitle language, tap **Start live subtitles**,
   and grant microphone and **Display over other apps** permission. Use the overlay's close button
   or the app's **Stop live subtitles** button to stop recording.

The app captures sound with the microphone; it does not directly capture audio streams from other
apps. Use the phone speaker for audio playing on the device. Microphone audio is sent to the backend
URL you configure. Plain HTTP is enabled for local development only; use HTTPS and protect the
backend before using it outside a trusted local network. Android may prevent overlays on protected
system screens, and the overlay permission can be revoked at any time.

### Publishing the Android download
The website shows a download link only when `frontend/public/downloads/android-release.json` and its
APK are present. No public release is included in this source tree. The backend still lacks
authentication and per-user project access, so it is not safe to expose publicly. Those controls,
Google sign-in, and an HTTPS GCP API must be implemented and deployed before creating a public APK.

After those release prerequisites are complete, set
`livesubApiUrl=https://YOUR_API_DOMAIN` in your user-level Gradle properties file
(`%USERPROFILE%\.gradle\gradle.properties`), then use Android Studio's **Build > Generate Signed
Bundle / APK** action to create a signed release APK. Keep the signing keystore and its passwords
private and backed up. Then stage the signed APK from `app/build/outputs/apk/release/app-release.apk`
for the website:
```powershell
cd ..\..
.\mobile\android\scripts\publish-apk.ps1 `
  -ApkPath .\mobile\android\app\build\outputs\apk\release\app-release.apk `
  -Version 1.0.0
```
The script verifies the APK signature, rejects debug-signed APKs, and writes the release manifest
and APK under `frontend/public/downloads`. Build and deploy the website after staging these files.

## 5. Docker (both services)
```bash
cp backend/.env.example backend/.env
docker compose up --build
```
App: http://localhost:8080 (nginx serves the UI and proxies `/api` and `/ws` to the backend on :8000).

## 6. Configuration (`backend/.env`)
| Variable | Purpose |
|---|---|
| `WHISPER_MODEL` | `tiny/base/small/medium/large-v3`. **Kannada & Malayalam need `medium` or `large-v3` for good accuracy.** |
| `WHISPER_DEVICE` / `WHISPER_COMPUTE_TYPE` | `auto`/`cpu`/`cuda` and `int8` (CPU) / `float16` (GPU) |
| `TRANSLATION_PROVIDER` | `google_free` (no key, default), `google_cloud`, `libretranslate`, `nllb` (offline) |
| `GOOGLE_TRANSLATE_API_KEY` | Required for `google_cloud` (Cloud Translation API v2 key) |
| `LIBRETRANSLATE_URL` / `LIBRETRANSLATE_API_KEY` | For `libretranslate` |
| `MAX_UPLOAD_MB`, `CORS_ORIGINS`, `STORAGE_DIR`, `FFMPEG_BIN` | Server limits and paths |
| `TEMP_CLEANUP_HOURS`, `VIDEO_RETENTION_HOURS` | Housekeeping (temp audio is always deleted after each job) |

**Translation providers** live in `backend/app/ai/translation_provider.py`. To add one, subclass
`TranslationProvider`, implement `translate_batch`, and register it in `_PROVIDERS`.
`google_free` uses an unofficial endpoint via `deep-translator` — fine for development; use
`google_cloud` (set the API key) or the offline `nllb` provider (uncomment `transformers`, `torch`,
`sentencepiece` in `requirements.txt`) for production.

### Free, unlimited translation (recommended): offline NLLB
```bash
cd backend && pip install -r requirements-nllb.txt
# in backend/.env
TRANSLATION_PROVIDER=nllb
```
The first translation downloads the model (~2.5 GB) once; after that it works offline with no rate limits.
Use `NLLB_MODEL=facebook/nllb-200-distilled-1.3B` for better quality (bigger and slower).

## 7. API
| Method | Path | |
|---|---|---|
| POST | `/api/videos/upload` | multipart `file` → audio or video project |
| POST | `/api/videos/{id}/process` | `{source_language: "auto"\|code, target_language}` starts the job |
| GET | `/api/videos/{id}/status` | stage, progress %, ETA, error |
| WS | `/ws/videos/{id}` | pushes the same status object |
| POST | `/api/videos/{id}/cancel` | cancels a running job |
| GET | `/api/videos/{id}/subtitles?lang=kn` | segments (`id,start,end,original_text,translated_text,source_language,target_language`) |
| PUT | `/api/videos/{id}/subtitles` | saves editor changes |
| POST | `/api/videos/{id}/translate` | `{target_language}` adds another language |
| GET | `/api/videos/{id}/download?format=srt\|vtt\|json&lang=kn&text=translated\|original\|both` | file download |
| GET | `/api/videos`, `/api/videos/{id}/stream`, `DELETE /api/videos/{id}` | projects & Range-enabled playback |
| GET | `/api/languages`, `/health` | metadata |
| POST | `/api/live/translate` | Multipart 16 kHz mono PCM WAV chunk (`audio`, max 10 seconds), source and target language codes → recognized and translated text |

## 8. Tests
```bash
cd backend && pytest
```
Covers timestamp formats, SRT/VTT/JSON export, segment splitting/sync, edit persistence, an end-to-end
pipeline run with real FFmpeg, and (when FastAPI/httpx are installed) the HTTP API.

## 9. Troubleshooting
- **"Cannot reach the backend"** — start uvicorn; check Settings → API URL; check `CORS_ORIGINS` includes your frontend origin.
- **`FFmpeg not found`** — install FFmpeg or set `FFMPEG_BIN` / `FFPROBE_BIN` to full paths.
- **First job is slow** — the Whisper model is downloading/loading; later jobs reuse it.
- **Poor Kannada/Malayalam text** — set `WHISPER_MODEL=medium` or `large-v3` (GPU strongly recommended for large-v3).
- **CUDA errors** — use `WHISPER_DEVICE=cpu` and `WHISPER_COMPUTE_TYPE=int8`, or install CUDA 12 + cuDNN 9.
- **Translation errors with `google_free`** — rate limited; switch to `google_cloud` or `nllb`.
- **MKV / some MOV won't play** — the backend remuxes/transcodes a browser-friendly `preview.mp4` after processing.
- **Upload rejected (413)** — raise `MAX_UPLOAD_MB` (and nginx `client_max_body_size` if proxying).
- **WebSocket blocked by a proxy** — the UI automatically falls back to polling `/status`.

## 10. Deployment notes
- Build the UI with `npm run build` (set `VITE_API_URL` to your API origin, or leave empty behind a reverse proxy) and serve `dist/`.
- Run the API with `uvicorn app.main:app --host 0.0.0.0 --port 8000` behind HTTPS; set `CORS_ORIGINS` to your site origin.
- Persist `STORAGE_DIR` (uploads + SQLite). Use a GPU host for large Whisper models.
- Jobs run in an in-process worker pool (`MAX_CONCURRENT_JOBS`); for multi-instance scale, move them to a queue (Celery/RQ).
- There is no user authentication yet — add it before exposing the service publicly.
