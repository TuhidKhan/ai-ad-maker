# AI Ad Maker for Small Shops

One photo and a short description become a narrated 720p MP4. Read [the learning guide](LEARNING_NOTES.md) alongside the code. The app is a single-worker learning demo. Anyone who can reach it can use its configured providers. Limit access and provider spend before sharing publicly.

## Windows PowerShell

Use a clean working tree in your existing repository. If you have local changes, save them first.

~~~powershell
git fetch origin upgrade
git switch upgrade
git pull --ff-only origin upgrade
git branch --show-current
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
npm.cmd --prefix frontend ci
ffmpeg -version
ffprobe -version
~~~

If Git cannot find the local branch, run `git switch --track origin/upgrade` after fetching. For a fresh copy use `git clone --single-branch -b upgrade https://github.com/TuhidKhan/ai-ad-maker.git` and `Set-Location ai-ad-maker` instead of fetching and switching.

Use Python 3.12+ and Node 24. If the media tools are missing, run `winget install --id Gyan.FFmpeg.Essentials --exact` and reopen PowerShell. Confirm both version commands work. Use your existing backend credentials. At least one of GEMINI_API_KEY or GROQ_API_KEY is needed for a live draft. Edge uses an online service without an API key. Gemini voice uses GEMINI_API_KEY. ElevenLabs needs ELEVENLABS_API_KEY only if selected. Do not put keys in React or Git.

### Terminal one, from the repository root

~~~powershell
.\.venv\Scripts\python.exe backend\smoke_test.py
.\.venv\Scripts\python.exe -m uvicorn main:app --app-dir backend --host 127.0.0.1 --port 18123 --reload
~~~

### Terminal two, from the same root

~~~powershell
$env:API_TARGET = "http://127.0.0.1:18123"
Invoke-RestMethod "$env:API_TARGET/health"
npm.cmd --prefix frontend run dev
~~~

Open the URL printed by Vite. The alternative port avoids conflicts. With port 8000, leave API_TARGET unset. For a single-server rehearsal, stop both processes, run `npm.cmd --prefix frontend run build`, start terminal one's Uvicorn command again and visit http://127.0.0.1:18123/. Rebuild after UI edits.

## One Render service

1. Connect the repository as a Docker web service on **upgrade** at repository root, or select that branch when creating a Blueprint from render.yaml. Check the branch before the first deploy. Do not add a separate static site.
2. Add the needed backend credentials in Render Environment. The Docker build uses npm ci and Vite, then copies dist to the Python image. Debian installs FFmpeg, FFprobe and fonts-dejavu-core. Check build logs for ffprobe and drawtext. Uvicorn binds 0.0.0.0 using PORT, default 10000. Keep one instance and one worker because job state lives in one process.
3. Verify /health returns JSON, / loads React, /voice/options lists three engines and /storage/projects.json is inaccessible. Render a real short ad and check the Linux font, playback, captions, download, outbound TTS access and memory usage. Test a 60s ad separately.
4. Download promptly. Free disk is temporary. Spin-down, restart or redeploy can erase uploads, approvals and output. Jobs disappear on restart. Use object storage plus a database for lasting projects. There is no account system or automatic cleanup on a long-running PC.

See [Render web services](https://render.com/docs/web-services) and [free instance limits](https://render.com/docs/free).
