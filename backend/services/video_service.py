import json
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import textwrap
import uuid
import config

BG_MUSIC_PATH = config.BASE_DIR / "assets" / "bg_music.wav"
FONTS_DIR = config.BASE_DIR / "assets" / "fonts"


def _find_bin(name: str) -> str:
    path = shutil.which(name)
    if path:
        return path
    winget_root = Path.home() / "AppData/Local/Microsoft/WinGet/Packages"
    if winget_root.exists():
        matches = list(winget_root.rglob(f"{name}.exe"))
        if matches:
            return str(matches[0])
    raise RuntimeError(f"{name} not found. Run 'winget install Gyan.FFmpeg' in terminal, then restart VS Code.")


def audio_seconds(audio_path: Path) -> float:
    """Measure the saved audio file duration with FFprobe."""
    ffprobe_bin = _find_bin("ffprobe")
    result = subprocess.check_output([
        ffprobe_bin, "-v", "error", "-show_entries", "format=duration",
        "-of", "default=nw=1:nk=1", str(audio_path)
    ], timeout=15)
    seconds = float(result)
    if not 0 < seconds < 600:
        raise ValueError("Invalid recording length")
    return seconds


def _prepare_fonts() -> tuple[str, str, str]:
    """Use bundled SIL-OFL Montserrat fonts (with system fallbacks) via local filenames."""
    specs = [
        ("_m_ebi.ttf", [
            FONTS_DIR / "Montserrat-ExtraBoldItalic.ttf",
            Path("C:/Windows/Fonts/arialbi.ttf"),
            Path("/usr/share/fonts/truetype/dejavu/DejaVuSans-BoldOblique.ttf"),
        ]),
        ("_m_b.ttf", [
            FONTS_DIR / "Montserrat-Bold.ttf",
            Path("C:/Windows/Fonts/arialbd.ttf"),
            Path("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"),
        ]),
        ("_m_sb.ttf", [
            FONTS_DIR / "Montserrat-SemiBold.ttf",
            Path("C:/Windows/Fonts/arial.ttf"),
            Path("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"),
        ]),
    ]
    for dest_name, candidates in specs:
        dest = config.VIDEOS_DIR / dest_name
        if not dest.exists():
            shutil.copy(next(f for f in candidates if f.exists()), dest)
    return "_m_ebi.ttf", "_m_b.ttf", "_m_sb.ttf"


def _analyze_photo(ffmpeg_bin: str, photo_path: Path) -> dict:
    """Sample corner uniformity (for studio bg removal) and product accent color."""
    try:
        raw = subprocess.check_output([
            ffmpeg_bin, "-v", "error", "-i", str(photo_path),
            "-vf", "scale=8:8", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"
        ], timeout=10)
        px = [(raw[i], raw[i + 1], raw[i + 2]) for i in range(0, min(len(raw), 192), 3)]
        corners = [px[0], px[7], px[56], px[63]]
        avg_c = tuple(sum(c[i] for c in corners) // 4 for i in range(3))
        max_corner_diff = max(abs(c[i] - avg_c[i]) for c in corners for i in range(3))

        center = [px[r * 8 + c] for r in range(2, 6) for c in range(2, 6)]
        vivid = [p for p in center if max(p) - min(p) > 25]
        accent = vivid[0] if vivid else (34, 45, 74)
        center_diff = max(abs(center[5][i] - avg_c[i]) for i in range(3))
        uniform_bg = max_corner_diff < 38 and center_diff > 35

        left_rgb = (max(10, int(accent[0] * 0.16)), max(12, int(accent[1] * 0.16)), max(20, int(accent[2] * 0.22)))
        right_rgb = (max(32, min(115, int(accent[0] * 0.55 + 24))), max(38, min(125, int(accent[1] * 0.55 + 26))), max(52, min(145, int(accent[2] * 0.60 + 34))))
        bg_hex = f"{avg_c[0]:02x}{avg_c[1]:02x}{avg_c[2]:02x}"
        return {"uniform_bg": uniform_bg, "bg_hex": bg_hex, "left": left_rgb, "right": right_rgb}
    except Exception:
        return {"uniform_bg": False, "bg_hex": "ffffff", "left": (14, 18, 30), "right": (44, 54, 82)}


def split_script_grammatically(script: str, fallback_lines: list[str]) -> list[str]:
    """Split script at natural punctuation and clause boundaries into 3-6 word phrases."""
    text = (script or "").strip()
    if not text:
        return [l.strip() for l in fallback_lines if l.strip()]

    raw_clauses = [c.strip() for c in re.split(r"(?<=[.!?,;—])\s+", text) if c.strip()]
    phrases = []
    for clause in raw_clauses:
        words = clause.split()
        if len(words) <= 6:
            phrases.append(clause)
            continue
        split_at = None
        for i in range(2, len(words) - 1):
            if words[i].lower() in {"and", "with", "for", "by", "that", "built", "designed", "crafted", "made"}:
                if 2 <= i <= 6:
                    split_at = i
                    break
        if split_at:
            phrases.append(" ".join(words[:split_at]))
            rem = words[split_at:]
            while len(rem) > 6:
                phrases.append(" ".join(rem[:5]))
                rem = rem[5:]
            if rem:
                phrases.append(" ".join(rem))
        else:
            for i in range(0, len(words), 5):
                chunk = words[i : i + 5]
                if len(words) - (i + 5) == 1:
                    chunk = words[i : i + 6]
                    phrases.append(" ".join(chunk))
                    break
                phrases.append(" ".join(chunk))
    return [p for p in phrases if p.strip()]


def _enforce_non_overlapping(raw_intervals: list[tuple[str, float, float]], max_end: float) -> list[tuple[str, float, float]]:
    """Guarantee strictly sequential, non-overlapping phrase windows inside [0, max_end - 0.04]."""
    if not raw_intervals or max_end <= 0.2:
        return []
    safe_limit = round(max(0.2, max_end - 0.04), 2)
    last_raw_end = max(safe_limit, raw_intervals[-1][2])
    scale = safe_limit / last_raw_end if last_raw_end > safe_limit else 1.0

    clean = []
    cursor = 0.0
    for phrase, st, en in raw_intervals:
        s = round(max(cursor, st * scale), 2)
        e = round(min(safe_limit, en * scale), 2)
        if e - s < 0.18:
            e = min(safe_limit, round(s + 0.18, 2))
        if e > s + 0.05:
            clean.append((phrase, s, e))
            cursor = round(e + 0.03, 2)
    return clean


def align_phrases_to_narration(phrases: list[str], max_duration: float, audio_path: Path) -> list[tuple[str, float, float]]:
    """Map phrases to actual Edge TTS word timestamps when available, or punctuation-weighted timing."""
    if not phrases or max_duration <= 0.2:
        return []
    words_file = audio_path.with_suffix(".words.json")
    if words_file.is_file():
        try:
            word_events = json.loads(words_file.read_text(encoding="utf-8"))
            phrase_tokens = [[t for t in re.findall(r"\w+", p)] for p in phrases]
            total_tokens = sum(len(t) for t in phrase_tokens)
            if word_events and len(word_events) >= total_tokens * 0.7:
                raw = []
                w_idx = 0
                for i, (phrase, toks) in enumerate(zip(phrases, phrase_tokens)):
                    n_w = max(1, len(toks))
                    start_ev = word_events[min(w_idx, len(word_events) - 1)]
                    end_idx = min(len(word_events) - 1, w_idx + n_w - 1)
                    end_ev = word_events[end_idx]
                    st = float(start_ev["start"])
                    en = max_duration if i == len(phrases) - 1 else float(end_ev["end"]) + 0.08
                    raw.append((phrase, st, max(st + 0.2, en)))
                    w_idx += n_w
                return _enforce_non_overlapping(raw, max_duration)
        except Exception:
            pass

    weights = []
    for p in phrases:
        pause = 0.35 if p.endswith((".", "!", "?")) else (0.18 if p.endswith(",") else 0.0)
        weights.append(max(4.0, len(p) * 0.065 + pause))
    total_w = sum(weights)
    raw = []
    cursor = 0.0
    for i, (p, w) in enumerate(zip(phrases, weights)):
        dur = (w / total_w) * max_duration
        st = cursor
        en = max_duration if i == len(phrases) - 1 else cursor + dur
        raw.append((p, st, en))
        cursor = en
    return _enforce_non_overlapping(raw, max_duration)


def build_ad_video(
    project_id: str,
    photo_filename: str,
    audio_filename: str,
    overlay_lines: list[str],
    target_seconds: int = 15,
    on_progress=None,
    brand_name: str = "",
    whatsapp: str = "",
    email: str = "",
    cta: str = "",
    approved_script: str = "",
    music_enabled: bool = True,
) -> str:
    ffmpeg_bin = _find_bin("ffmpeg")
    photo_path = config.UPLOADS_DIR / photo_filename
    audio_path = config.AUDIO_DIR / audio_filename
    voice_duration = audio_seconds(audio_path)

    # Reserve a dedicated final 2.0s branded CTA scene while never cutting off narration.
    cta_scene_sec = 2.0
    total_duration = max(float(target_seconds), voice_duration + cta_scene_sec)
    cta_start = round(total_duration - cta_scene_sec, 2)
    fps = 30
    frames = max(1, round(total_duration * fps))

    style = _analyze_photo(ffmpeg_bin, photo_path)
    lr, lg, lb = style["left"]
    rr, rg, rb = style["right"]

    # Compute smooth studio gradient + spotlight on 1 single 480x270 frame, then bicubic-upscale to 1080p.
    # Why: 400x faster than 25-frame 1080p geq and prevents zoompan from multiplying 25 input frames.
    bg_expr = (
        f"color=c=black:s=480x270:r=1:d=1,trim=end_frame=1,format=rgba,"
        f"geq=r='{lr}+({rr}-{lr})*X/W+26*exp(-((X-352)*(X-352)+(Y-130)*(Y-130))/11250)':"
        f"g='{lg}+({rg}-{lg})*X/W+28*exp(-((X-352)*(X-352)+(Y-130)*(Y-130))/11250)':"
        f"b='{lb}+({rb}-{lb})*X/W+34*exp(-((X-352)*(X-352)+(Y-130)*(Y-130))/11250)':"
        f"a='255',scale=1920:1080:flags=bicubic[studio_bg];"
    )

    # Single-frame soft elliptical ground shadow beneath the product.
    shadow_expr = (
        "color=c=0x03050a:s=680x110:r=1:d=1,trim=end_frame=1,format=rgba,"
        "geq=r='0':g='0':b='0':a='165*max(0,1-hypot((X-W/2)/(W*0.46),(Y-H/2)/(H*0.46)))',"
        "boxblur=18:2[shadow];"
    )

    # Sharp single-frame product on the right (no clipping or distortion).
    if style["uniform_bg"]:
        fg_prep = f"[0:v]trim=end_frame=1,scale=780:760:force_original_aspect_ratio=decrease,format=rgba,colorkey=0x{style['bg_hex']}:0.14:0.06[fg_prod];"
    else:
        fg_prep = "[0:v]trim=end_frame=1,scale=760:740:force_original_aspect_ratio=decrease,format=rgba[fg_prod];"

    # Compose 1 single high-res frame (2304x1296 Lanczos), then run smooth ease-in-out push-in to 1080p30.
    motion_chain = (
        bg_expr + shadow_expr + fg_prep
        + "[studio_bg][shadow]overlay=1410-w/2:875-h/2[bg_sh];"
        + "[bg_sh][fg_prod]overlay=1410-w/2:510-h/2,"
        + "scale=2304:1296:flags=lanczos,"
        + f"zoompan=z='1+0.06*(0.5*(1-cos(PI*on/{frames})))':"
        + f"x='(iw-iw/zoom)*(0.5+0.04*(0.5*(1-cos(PI*on/{frames}))))':"
        + f"y='(ih-ih/zoom)*0.5':d={frames}:s=1920x1080:fps={fps},setsar=1[scene];"
    )

    # Single-frame white rounded CTA pill repeated cleanly across the timeline.
    has_cta = bool(cta.strip())
    if has_cta:
        pill_expr = (
            "color=c=white:s=340x72:r=1:d=1,trim=end_frame=1,format=rgba,"
            "geq=r='255':g='255':b='255':"
            "a='if(lte(hypot(max(0,36-X)+max(0,X-(W-36)),max(0,36-Y)+max(0,Y-(H-36))),36),248,0)'[cta_pill];"
            "[scene][cta_pill]overlay=110:700:eof_action=repeat"
        )
    else:
        pill_expr = "[scene]null"

    overlay_filters = []
    temp_files = []
    font_ebi, font_b, font_sb = _prepare_fonts()

    def add_text_file(tag: str, content: str) -> str:
        name = f"cap_{project_id}_{tag}.txt"
        path = config.VIDEOS_DIR / name
        # Always write Unix LF (\n) so Windows FFmpeg never renders \r\n as double blank lines.
        path.write_text(content, encoding="utf-8", newline="\n")
        temp_files.append(path)
        return name

    # Top-left Brand
    if brand_name.strip():
        b_file = add_text_file("brand", f"///  {brand_name.strip().upper()}")
        overlay_filters.append(
            f"drawtext=fontfile={font_b}:textfile={b_file}:expansion=none:"
            f"fontcolor=white:fontsize=32:x=110:y=78"
        )

    # Synchronized grammatical phrases with clean positive line_spacing=18 so wrapped lines never collide.
    phrases = split_script_grammatically(approved_script, overlay_lines)
    timed_phrases = align_phrases_to_narration(phrases, min(voice_duration, cta_start), audio_path)
    for i, (phrase, st, en) in enumerate(timed_phrases):
        wrapped = "\n".join(textwrap.wrap(phrase.upper(), width=17)[:3])
        p_file = add_text_file(f"phr_{i}", wrapped)
        fade = min(0.20, round((en - st) * 0.25, 2))
        alpha_expr = f"if(lt(t,{st}+{fade}),(t-{st})/{fade},if(gt(t,{en}-{fade}),({en}-t)/{fade},1))"
        y_slide = f"405-text_h/2+12*max(0,1-(t-{st})/0.22)"
        overlay_filters.append(
            f"drawtext=fontfile={font_ebi}:textfile={p_file}:expansion=none:"
            f"fontcolor=white:fontsize=64:line_spacing=10:"
            f"shadowcolor=black@0.45:shadowx=2:shadowy=3:"
            f"x=110:y='{y_slide}':alpha='{alpha_expr}':enable='gte(t,{st})*lt(t,{en})'"
        )

    # Dedicated final 2-second branded CTA headline
    closing_text = f"{cta.strip().upper()} TODAY." if cta.strip() else (brand_name.strip().upper() or "DISCOVER MORE.")
    end_file = add_text_file("end_cta", "\n".join(textwrap.wrap(closing_text, width=16)[:2]))
    end_alpha = f"min(1,(t-{cta_start})/0.28)"
    overlay_filters.append(
        f"drawtext=fontfile={font_ebi}:textfile={end_file}:expansion=none:"
        f"fontcolor=white:fontsize=68:line_spacing=10:"
        f"shadowcolor=black@0.45:shadowx=2:shadowy=3:"
        f"x=110:y=405-text_h/2:alpha='{end_alpha}':enable='gte(t,{cta_start})'"
    )

    # White rounded CTA pill label + arrow
    if has_cta:
        cta_file = add_text_file("cta", f"{cta.strip()}   \u2192")
        overlay_filters.append(
            f"drawtext=fontfile={font_b}:textfile={cta_file}:expansion=none:"
            f"fontcolor=0x0f172a:fontsize=28:x=110+(340-text_w)/2:y=700+(72-text_h)/2"
        )

    # WhatsApp & Email footer (empty optional fields hidden)
    contact_parts = []
    if whatsapp.strip():
        contact_parts.append(f"WA: {whatsapp.strip()}")
    if email.strip():
        contact_parts.append(f"EMAIL: {email.strip()}")
    if contact_parts:
        c_file = add_text_file("contact", "     •     ".join(contact_parts))
        overlay_filters.append("drawbox=x=0:y=ih-88:w=iw:h=88:color=0x060911@0.65:t=fill")
        overlay_filters.append(
            f"drawtext=fontfile={font_sb}:textfile={c_file}:expansion=none:"
            f"fontcolor=0xf1f5f9:fontsize=24:x=110:y=h-44-text_h/2"
        )

    video_chain = motion_chain + pill_expr + ("," + ",".join(overlay_filters) if overlay_filters else "") + "[vout]"
    dur_str = str(round(total_duration, 2))
    use_music = bool(music_enabled and BG_MUSIC_PATH.is_file())

    if use_music:
        fade_out_st = round(max(0.0, total_duration - 1.4), 2)
        audio_chain = (
            f"[1:a]aresample=48000,aformat=channel_layouts=stereo,apad=whole_dur={dur_str}[voice];"
            f"[voice]asplit=2[v_sc][v_mix];"
            f"[2:a]atrim=0:{dur_str},asetpts=PTS-STARTPTS,volume=0.16,"
            f"afade=t=in:d=0.8,afade=t=out:st={fade_out_st}:d=1.4[mus];"
            f"[mus][v_sc]sidechaincompress=threshold=0.018:ratio=7:attack=25:release=450[mus_duck];"
            f"[v_mix][mus_duck]amix=inputs=2:duration=first:normalize=0[aout]"
        )
    else:
        audio_chain = f"[1:a]aresample=48000,aformat=channel_layouts=stereo,apad=whole_dur={dur_str}[aout]"

    out_name = f"{project_id}_{uuid.uuid4().hex[:6]}.mp4"
    cmd = [ffmpeg_bin, "-y", "-i", str(photo_path), "-i", str(audio_path)]
    if use_music:
        cmd.extend(["-stream_loop", "-1", "-i", str(BG_MUSIC_PATH)])
    cmd.extend([
        "-filter_complex", f"{video_chain};{audio_chain}",
        "-map", "[vout]", "-map", "[aout]",
        "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "20",
        "-c:a", "aac", "-ar", "48000", "-ac", "2", "-b:a", "192k",
        "-t", dur_str,
        "-preset", "ultrafast", "-threads", "0", "-movflags", "+faststart",
        "-progress", "pipe:1", "-nostats",
        out_name,
    ])

    try:
        with tempfile.TemporaryFile(mode="w+", encoding="utf-8", errors="replace") as err_file:
            proc = subprocess.Popen(
                cmd, cwd=str(config.VIDEOS_DIR),
                stdout=subprocess.PIPE, stderr=err_file,
                text=True, errors="replace",
            )
            total_us = max(1, int(total_duration * 1_000_000))
            if proc.stdout:
                for line in proc.stdout:
                    if on_progress and line.startswith("out_time_us="):
                        try:
                            us = int(line.split("=", 1)[1].strip())
                            on_progress(max(5, min(98, int((us / total_us) * 100))))
                        except ValueError:
                            pass
            proc.wait(timeout=420)
            if proc.returncode != 0:
                err_file.seek(0)
                raise RuntimeError(err_file.read()[-400:])
        if on_progress:
            on_progress(100)
        return out_name
    finally:
        for tf in temp_files:
            tf.unlink(missing_ok=True)
