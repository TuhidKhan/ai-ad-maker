from pathlib import Path
import re
import shutil
import subprocess
import uuid
import config


def _find_ffmpeg() -> str:
    # Locate the FFmpeg video tool on this computer.
    # Why: Gives a friendly install command instead of a cryptic Windows error if FFmpeg is missing.
    path = shutil.which("ffmpeg")
    if not path:
        raise RuntimeError("FFmpeg not found. Run 'winget install Gyan.FFmpeg' in terminal, then restart VS Code.")
    return path


def audio_seconds(audio_path: Path) -> float:
    """Measure the saved file so captions finish with the actual voice."""
    result = subprocess.check_output([
        "ffprobe", "-v", "error", "-show_entries", "format=duration",
        "-of", "default=nw=1:nk=1", str(audio_path)
    ], timeout=15)
    seconds = float(result)
    if not 0 < seconds < 600:
        raise ValueError("Invalid recording length")
    return seconds


def _prepare_local_font() -> str:
    # Copy a standard Windows bold font into storage/videos/_font.ttf once.
    # Why: A simple filename avoids Windows "C:" colon bugs inside FFmpeg's drawtext filter.
    local_font = config.VIDEOS_DIR / "_font.ttf"
    if not local_font.exists():
        # Use the Windows font locally and Debian DejaVu on Render.
        fonts = [Path("C:/Windows/Fonts/arialbd.ttf"), Path("C:/Windows/Fonts/arial.ttf"),
                 Path("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf")]
        shutil.copy(next(font for font in fonts if font.exists()), local_font)
    return "_font.ttf"


def build_ad_video(project_id: str, photo_filename: str, audio_filename: str, overlay_lines: list[str]) -> str:
    # Build the final MP4: slow smooth zoom on photo + timed bottom captions + approved voice.
    # Why: Joins all approved pieces from earlier steps into one downloadable advertisement video.
    ffmpeg_bin = _find_ffmpeg()
    photo_path = config.UPLOADS_DIR / photo_filename
    audio_path = config.AUDIO_DIR / audio_filename
    duration = audio_seconds(audio_path)
    frames = int(duration * 25) + 12

    # Fit any photo shape cleanly into 1280x720 HD, upscale 2x for jitter-free motion, then slowly zoom in.
    # Leave a safety margin for motion, then add a separate 120px caption strip.
    filters = [
        "scale=1152:540:force_original_aspect_ratio=decrease",
        "pad=1280:600:(ow-iw)/2:(oh-ih)/2:0x181825",
        "scale=2560:1200",
        f"zoompan=z='1+0.08*on/{frames}':x='(iw-iw/zoom)*(0.4+0.2*on/{frames})':"
        f"y='(ih-ih/zoom)/2':d={frames}:s=1280x600:fps=25",
        "pad=1280:720:0:0:0x10101f,setsar=1",
    ]
    clean_lines = [line.strip() for line in overlay_lines if line.strip()]
    temp_files = []
    if clean_lines:
        font_name = _prepare_local_font()
        slot = duration / len(clean_lines)
        for i, text in enumerate(clean_lines):
            cap_name = f"cap_{project_id}_{i}.txt"
            cap_file = config.VIDEOS_DIR / cap_name
            import textwrap
            cap_file.write_text(textwrap.fill(text, width=30), encoding="utf-8")
            temp_files.append(cap_file)
            start, end = round(i * slot, 2), round((i + 1) * slot, 2)
            filters.append(
                f"drawtext=fontfile={font_name}:textfile={cap_name}:expansion=none:"
                f"fontcolor=white:fontsize=34:line_spacing=6:"
                f"x=(w-text_w)/2:y=660-text_h/2:enable='gte(t,{start})*lt(t,{end})'"
            )

    out_name = f"{project_id}_{uuid.uuid4().hex[:6]}.mp4"
    cmd = [
        ffmpeg_bin, "-y",
        "-i", str(photo_path),
        "-i", str(audio_path),
        "-vf", ",".join(filters),
        "-c:v", "libx264", "-pix_fmt", "yuv420p",
        "-c:a", "aac", "-t", str(duration), "-preset", "veryfast", "-threads", "2", "-movflags", "+faststart",
        out_name,
    ]
    try:
        res = subprocess.run(cmd, cwd=str(config.VIDEOS_DIR), capture_output=True, text=True, errors="replace", timeout=360)
        if res.returncode != 0:
            raise RuntimeError(res.stderr[-400:])
        return out_name
    finally:
        for tf in temp_files:
            tf.unlink(missing_ok=True)
