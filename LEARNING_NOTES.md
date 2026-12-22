# Learning the upgrade

Start with one pretend shop selling a blue notebook. Keep the browser Network panel open and predict what each click sends before you try it. Use [the Windows setup and Render guide](README.md) first.

## Short audit

The original code already had four React components, upload and preview, editable spoken copy, Gemini then Groq fallback, 12 voices, JSON approvals, FFmpeg zoom and a download. Missing pieces included provider choice for writing, length targets, previews, background jobs, final approval and single-service deployment. The browser hardcoded loopback and checked once. Localhost worked only when the expected backend and allowed origin were available. The old audio check accepted any existing filename, a retry could keep stale audio, duration could silently become 12 seconds, captions overlapped the picture and the only font path was Windows-specific.

## Learn by following one project

### 1. Connection and layout

App.jsx owns step and project. Children call onComplete with the saved object. This keeps progress tied to a successful response. The sidebar reads step, while the shared footer stays mounted. Tailwind compiles classes via vite.config.js. Inter loads remotely with a system fallback.

App.refresh calls checkBackendHealth in api.js. A relative /health goes through Vite in development and straight to FastAPI in production. A deployed hardcoded 127.0.0.1 would point to the visitor's own PC. CORS permits direct local development requests. The proxy normally keeps both sides on one browser origin.

**Test** Stop FastAPI and restart it while Vite stays running. Expect Offline then Connected after the next 15-second check. Resize to phone width and check all four labels and both footer links.

### 2. Upload and storage

The instant preview is a temporary browser URL. Approval sends multipart form data so one request carries bytes and words. FastAPI assigns a random project ID and stores the image separately. config.py writes a temporary JSON file and replaces the old one under a lock. This avoids competing updates within one worker. Refreshing React loses the current step. Disk persistence alone does not create a resume screen.

**Test** Try a blank line and then a JPG under 10 MB with "Blue notebook, 80 pages". Check that only approval sends the photo. Find the returned project_id in the Network response.

### 3. Draft and length

The target guides the prompt at 2.4 words per second. For 30 seconds that means about 72 words. The writer returns two fields, for example

~~~json
{"script":"Meet your new blue notebook.","overlay_lines":["Blue notebook","80 pages"]}
~~~

The API adds project_id and provider. _parse_ai_json removes code fences, parses JSON and rejects malformed or empty fields. Auto tries Gemini then Groq if available. Explicit choice restricts the request to one writer. Edits stay in React until approval, which invalidates earlier recordings and videos.

**Test** Try each length, then edit a sentence and a caption. Approve and compare the Voice screen with your edit. If a provider is unavailable, check that explicit selection reports an error instead of silently switching.

### 4. Voice

VoiceStep divides the edited word count by 2.4 and rounds up. Only generating speech sends approved words to an engine. Edge is the default. No path automatically falls back to ElevenLabs. Previews are hosted static files, so an internet connection is required. The Google clips illustrate the named voices and may sound different from generated speech. Sources include [Edge samples](https://mail.seslimetin.com/ornek-sesler-data/), [Google voice samples](https://cloud.google.com/text-to-speech/docs/gemini-tts) and [ElevenLabs preview references](https://gist.github.com/betulsimsek/96a8b187eaeb5d2de158738738213aa9).

FFprobe measures the actual MP3 or WAV. Only the current project's draft_audio can be approved. Selecting a different card clears the previous recording from the screen.

**Test** Open each engine and count two female and two male cards. Play a preview and look for a static media GET with no generation POST. Generate Edge speech, compare estimated and recorded seconds, switch cards, regenerate and approve.

### 5. Video and deployment

FastAPI returns HTTP 202 and a jobId immediately. The single background encoder reads approved filenames. React polls once per second. FFmpeg fits the whole photo into a motion area, animates a small zoom and pan, then adds a separate 120-pixel strip. Each caption gets an equal share of the audio duration. This is approximate timing without word alignment. H.264 video and AAC narration go into a 1280 by 720 MP4. The output becomes final_video only on approval.

Docker builds React once. FastAPI registers APIs and media routes before mounting dist at the root so the frontend cannot hide /health. Each restart clears the job dictionary. See README for the Render checks and storage limits.

**Test** Use a tall photo, then a wide one. Watch all edges and the text strip, listen to the ending, retry and download the approved preview. Compare the preview filename to the final approval response request.

## Request journey for every control

Component names below refer to frontend/src/components. The middle function is in frontend/src/api.js. Backend handlers live in backend/main.py unless a service is named.

| Control | Journey |
| --- | --- |
| Choose file | UploadStep.handlePhotoChange creates an object URL locally |
| Upload Try Again | UploadStep inline reset revokes the URL and clears input |
| Approve & Continue | UploadStep.handleSubmit -> uploadProduct -> POST /upload -> upload_product -> config.save_projects -> App.onComplete |
| Writer and length | ScriptStep.setWriter and setSeconds update local choices for the next generation |
| Generate Script / Try Again | ScriptStep.loadNewScript -> generateScript -> POST /script/generate/{id} -> create_script -> script_service.generate_ad_script -> _call_gemini or _call_groq -> _parse_ai_json |
| Edit words and captions | ScriptStep.setScript and setOverlayLines change the local draft |
| Approve Script | ScriptStep.handleApprove -> approveScript -> POST /script/approve -> approve_script -> App.onComplete |
| Load / Retry voices | VoiceStep.loadCatalog -> fetchVoiceOptions -> GET /voice/options -> get_voice_options |
| Engine / card | VoiceStep.handleProviderChange -> choose, or choose directly |
| Sample play / pause | VoiceStep native audio controls -> voice.sample static file, no provider API |
| Generate Voice / Try Again | VoiceStep.handleGenerateVoice -> generateVoice -> POST /voice/generate -> create_voice -> voice_service.generate_voice -> selected _tts function -> video_service.audio_seconds |
| Play recording | VoiceStep native audio -> GET /storage/audio/{file} |
| Approve Voice & Make Video | VoiceStep.handleApprove -> approveVoice -> POST /voice/approve -> approve_voice -> App.onComplete -> VideoStep.runBuild |
| Automatic build / Try Again | VideoStep.runBuild -> generateVideo -> POST /video/generate/{id} -> create_video -> render -> video_service.build_ad_video. pollVideo -> GET /video/jobs/{jobId} -> job_status |
| Play / seek | VideoStep native controls -> GET /storage/videos/{file} |
| Approve Video | VideoStep.handleApprove -> approveVideo -> POST /video/approve/{id} -> approve_video |
| Download MP4 | VideoStep download link -> GET the same MP4 |
| Make Another Ad | VideoStep.onRestart -> App inline callback resets project and step |
| GitHub / LinkedIn | App footer anchors open external profiles in new tabs |

## Test checklist

- [ ] Run backend/smoke_test.py as shown in README. Expect a 3-second H.264/AAC file and a success message. It uses a tone and simulated provider replies and cleans up its test media.
- [ ] Run the five tests above in order. Check the sidebar changes from upcoming to current to done.
- [ ] Retry every stage. Check that no unapproved script or different recording reaches the MP4.
- [ ] Test missing credentials, an invalid photo, interrupted backend and unavailable preview host. Expect a useful error and a retry route.
- [ ] Confirm a fresh ad starts empty. Verify the footer on all four screens and the Download MP4 file in a separate player.
- [ ] After deployment repeat the live flow and confirm the Render checks in README.

## Ten quiz questions

1. Where does 127.0.0.1 point in a visitor's browser?
2. Why does Vite proxy media as well as /health?
3. Why does a photo upload use FormData?
4. Which value connects the photo to the approved script?
5. What should Auto do when Gemini returns an empty script?
6. Why should editing approved text invalidate a recording?
7. How many words does the prompt target for 45 seconds?
8. Which network request distinguishes a preview from real synthesis?
9. Why does the encoder use FFprobe instead of the requested duration?
10. What breaks if two independent workers own separate job dictionaries?

## Final tracked file tree

~~~text
ai-ad-maker/
  .dockerignore                 Docker context allowlist
  .gitignore                    Secret, dependency and output exclusions
  Dockerfile                    React build and Python runtime
  LEARNING_NOTES.md             This walkthrough
  README.md                     Setup and deployment
  render.yaml                   One web service
  backend/
    .env.example                Existing credential template
    config.py                   Storage paths, lock and JSON helpers
    main.py                     Routes, approvals and queue
    requirements.txt            Python dependencies
    smoke_test.py               Offline workflow checks
    services/
      script_service.py         Writer selection and parsing
      video_service.py          FFprobe and FFmpeg
      voice_service.py          Voice catalog, samples and synthesis
  frontend/
    index.html                  Page shell
    package.json                Scripts and packages
    package-lock.json           Resolved package versions
    vite.config.js              React, Tailwind and local proxy
    src/
      App.jsx                   Progress, health and footer
      api.js                    HTTP calls and polling
      index.css                 Shared responsive styles
      main.jsx                  React entry point
      components/
        ScriptStep.jsx          Editable script and captions
        UploadStep.jsx          Photo preview and upload
        VideoStep.jsx           Job status, player and download
        VoiceStep.jsx           Voice cards and timing
~~~

The two npm JSON files must remain valid JSON, which has no comment syntax. Their roles are explained above. Generated storage, dependencies and build output are deliberately excluded.

---

## Studio Upgrade Notes (UI, Durations, Smooth Video, Fast AI)

### 1. What Was Wrong
1. **UI:** Basic single-column form with no live product/caption preview, no drag-and-drop photo zone, and a plain `<select>` for duration.
2. **Durations:** Missing `10s`, not selectable during Upload, not saved in `projects.json`, and no live word-count or duration mismatch warnings.
3. **Video Quality:** `zoompan` had visible 1px shaking/jitter, linear zoom-in without easing out, flat dark-gray padding around portrait/square photos, and abrupt caption cuts at 25 FPS.
4. **Slow AI Script:** `gemini-3.8-flash` took **110.57 seconds** per request because default reasoning ("thinking") was active and `genai.Client` was rebuilt on every request.

### 2. Why It Happened
1. **Shaky Zoom:** FFmpeg `zoompan` crops integer `(x, y)` coordinates per frame; a `2x` upscale (`2560x1200`) still jumps visibly when panning slowly, and linear `on/frames` motion has no acceleration/deceleration.
2. **Slow AI:** `gemini-3.8-flash` defaults to deep thinking tokens before answering; plus recreating `genai.Client` adds extra TLS/HTTP overhead.

### 3. How We Fixed It
1. **UI:** Redesigned into a 3-pane light-theme creative studio (Left Sidebar, Center Editor, Right Live Preview) using Tailwind CSS + Inter + Indigo accent, plus drag-and-drop upload, duration pills, voice cards with preview play, and preserved footer.
2. **Durations:** Added `10s, 15s, 30s, 45s, 60s` everywhere (`frontend/src/durations.js`, `main.py`, `script_service.py`, `video_service.py`), saved `target_seconds` in `projects.json`, and added live word count + estimated/actual duration warnings.
3. **Smooth Video:** Upscaled composed frames 3x (`3840x2160` Lanczos), added cosine ease-in-out zoom (`100% -> 110% -> 100%`), blurred product-derived backdrop for portrait/square images, 30 FPS output, and smooth `0.3s` caption fade-in/fade-out.
4. **Fast AI:** Switched Gemini to `gemini-3.5-flash-lite` with `thinking_level="minimal"`, cached `genai.Client`, set 12s timeouts, and kept `Auto` fast (`~1.5s`).

### 4. How the New Code Works
- `UploadStep.jsx` stores photo preview, description, and `targetSeconds` in `App.jsx` (`draft` state) so the Right Preview Panel updates live.
- `ScriptStep.jsx` uses `durations.js` to calculate live word count and estimated speaking time (`words / 2.4`), warning if too short/long.
- `VoiceStep.jsx` plays prerecorded `voice.sample` clips locally, then compares FFprobe's actual `duration` against `targetSeconds`.
- `video_service.py` builds a `filter_complex` pipeline: blurred `[bg]` + sharp `[fg]` -> `3840x2160` Lanczos upscale -> cosine-eased `zoompan` at 30 FPS -> fading bottom `drawtext` captions + `apad` audio.

### 5. Which Files and Functions Changed
- `backend/services/script_service.py`: `_get_gemini_client()`, `_call_gemini()`, `_call_groq()`, `generate_ad_script()`
- `backend/services/video_service.py`: `_find_bin()`, `audio_seconds()`, `build_ad_video()`
- `backend/main.py`: `upload_product()`, `create_script()`, `approve_script()`, `render()`
- `backend/smoke_test.py`: Added `10s` duration check in `run()`
- `frontend/src/durations.js`: New shared duration/word-count helper
- `frontend/src/api.js`, `frontend/src/index.css`, `frontend/src/App.jsx`, `frontend/src/components/{UploadStep,ScriptStep,VoiceStep,VideoStep}.jsx`

### 6. How Smooth FFmpeg Zoom Works
1. Upscaling to `3840x2160` (`3x` of `1280x720`) makes each 1-pixel integer crop step shrink to `0.33px` in the final frame, removing jitter.
2. Wrapping progress in `0.5*(1-cos(PI*on/frames))` creates an **ease-in-out** curve (starts slow, moves smoothly, finishes slow).
3. `1 + 0.10*sin(PI * eased_progress)` smoothly zooms from `100%` to `110%` and back to `100%` without abrupt jumps.

### 7. How AI Latency Was Measured and Improved
- Measured live with Python `time.perf_counter()`:
  - **Before:** Gemini `gemini-3.8-flash` = **110.57s**, Groq = **1.68s**
  - **After:** Gemini `gemini-3.5-flash-lite` (`thinking_level="minimal"`) = **0.73s**, Auto = **1.58s**, Groq = **1.31s**

### 8. How Video Duration Is Controlled
- `10s` (20-25 words), `15s` (30-38 words), `30s` (65-75 words), `45s` (100-110 words), `60s` (135-150 words).
- After voice generation, FFprobe measures actual seconds. `video_service.py` never cuts off spoken words (`final_duration >= voice_duration`) and uses `apad` to hold cleanly up to `target_seconds` when within 2.5s.

### 9. How to Test Every Improvement
1. Run `smoke_test.py` inside `backend/` (`python smoke_test.py`).
2. Run `npm run build` inside `frontend/` to verify zero build errors.
3. Open `http://localhost:5173`, test drag-and-drop upload, all 5 duration buttons, Auto/Gemini/Groq script speed, 12 voice previews + recording, and final 30fps MP4 download.

### 10. Ten New Quiz Questions
1. Why did `gemini-3.8-flash` take 110+ seconds for a 35-word ad script, and what fixed it?
2. Why does `zoompan` look shaky when upscaling only `2x`, and how does `3x` Lanczos upscaling help?
3. What does the math expression `0.5 * (1 - cos(PI * on / frames))` do to camera speed?
4. Why do we blur the original product photo for the background of portrait/square images?
5. Why should we NEVER cut a video shorter than `audio_seconds()`?
6. What is the difference between `estimated speaking time` in Step 2 and `FFprobe duration` in Step 3?
7. Why do we cache `genai.Client` in `_GEMINI_CLIENTS` instead of creating a new one on every request?
8. Why does `ScriptStep.jsx` keep `Auto` sequential (Gemini then Groq) instead of calling both at the same time?
9. Why does `VoiceStep.jsx` use prerecorded `.sample` URLs for voice previews instead of calling `/voice/generate`?
10. Why do we keep `target_seconds` saved in `projects.json` instead of only in React state?
