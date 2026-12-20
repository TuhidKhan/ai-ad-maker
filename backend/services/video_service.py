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


def _get_audio_seconds(ffmpeg_bin: str, audio_path: Path) -> float:
    # Ask FFmpeg how many seconds long the approved voice file is.
    # Why: The PDF requires the photo zoom movement to match the exact voice length.
    proc = subprocess.run([ffmpeg_bin, "-i", str(audio_path)], capture_output=True, text=True)
    match = re.search(r"Duration:\s*(\d+):(\d+):(\d+\.\d+)", proc.stderr)
    if not match:
        return 12.0
    h, m, s = int(match.group(1)), int(match.group(2)), float(match.group(3))
    return max(4.0, h * 3600 + m * 60 + s)


def _prepare_local_font() -> str:
    # Copy a standard Windows bold font into storage/videos/_font.ttf once.
    # Why: A simple filename avoids Windows "C:" colon bugs inside FFmpeg's drawtext filter.
    local_font = config.VIDEOS_DIR / "_font.ttf"
    if not local_font.exists():
        win_font = Path("C:/Windows/Fonts/arialbd.ttf")
        if not win_font.exists():
            win_font = Path("C:/Windows/Fonts/arial.ttf")
        shutil.copy(win_font, local_font)
    return "_font.ttf"


def build_ad_video(project_id: str, photo_filename: str, audio_filename: str, overlay_lines: list[str]) -> str:
    # Build the final MP4: slow smooth zoom on photo + timed bottom captions + approved voice.
    # Why: Joins all approved pieces from earlier steps into one downloadable advertisement video.
    ffmpeg_bin = _find_ffmpeg()
    photo_path = config.UPLOADS_DIR / photo_filename
    audio_path = config.AUDIO_DIR / audio_filename
    duration = _get_audio_seconds(ffmpeg_bin, audio_path)
    frames = int(duration * 25) + 12

    # Fit any photo shape cleanly into 1280x720 HD, upscale 2x for jitter-free motion, then slowly zoom in.
    filters = [
        "scale=1280:720:force_original_aspect_ratio=decrease",
        "pad=1280:720:(ow-iw)/2:(oh-ih)/2:black",
        "scale=2560:1440",
        f"zoompan=z='min(zoom+0.0007,1.18)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d={frames}:s=1280x720:fps=25",
    ]

    # Divide the video time evenly across our short captions and show them in a neat bottom bar.
    # Why bottom bar: Easy to read at a comfortable pace and never covers the product in the center.
    clean_lines = [line.strip() for line in overlay_lines if line.strip()]
    temp_files = []
    if clean_lines:
        font_name = _prepare_local_font()
        slot = duration / len(clean_lines)
        for i, text in enumerate(clean_lines):
            cap_name = f"cap_{project_id}_{i}.txt"
            cap_file = config.VIDEOS_DIR / cap_name
            cap_file.write_text(text, encoding="utf-8")
            temp_files.append(cap_file)
            start, end = round(i * slot, 2), round((i + 1) * slot, 2)
            filters.append(
                f"drawtext=fontfile={font_name}:textfile={cap_name}:expansion=none:"
                f"fontcolor=white:fontsize=40:box=1:boxcolor=black@0.65:boxborderw=18:"
                f"x=(w-text_w)/2:y=h-115:enable='between(t,{start},{end})'"
            )

    out_name = f"{project_id}_{uuid.uuid4().hex[:6]}.mp4"
    cmd = [
        ffmpeg_bin, "-y",
        "-i", str(photo_path),
        "-i", str(audio_path),
        "-vf", ",".join(filters),
        "-c:v", "libx264", "-pix_fmt", "yuv420p",
        "-c:a", "aac", "-shortest",
        out_name,
    ]
    try:
        res = subprocess.run(cmd, cwd=str(config.VIDEOS_DIR), capture_output=True, text=True)
        if res.returncode != 0:
            raise RuntimeError(res.stderr[-400:])
        return out_name
    finally:
        for tf in temp_files:
            tf.unlink(missing_ok=True)
