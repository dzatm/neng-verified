#!/usr/bin/env python3
"""Render the demo terminal output into a ≤3-minute MP4 (terminal-style)."""
import os
import subprocess
import textwrap
from PIL import Image, ImageDraw, ImageFont

W, H = 1280, 720
BG = (13, 17, 23)
FG = (201, 209, 217)
GREEN = (63, 185, 80)
CYAN = (88, 166, 255)
YELLOW = (210, 153, 34)
FONT_PATH = "/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf"
FONT_BOLD = "/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf"
font = ImageFont.truetype(FONT_PATH, 19)
font_b = ImageFont.truetype(FONT_BOLD, 19)
font_title = ImageFont.truetype(FONT_BOLD, 44)
font_sub = ImageFont.truetype(FONT_PATH, 24)

OUT_DIR = "/tmp/demo-frames"
os.makedirs(OUT_DIR, exist_ok=True)

raw = open("/tmp/demo-output.txt").read().splitlines()
# Wrap long lines to terminal width
lines = []
for ln in raw:
    if len(ln) > 92:
        lines.extend(textwrap.wrap(ln, 92, subsequent_indent="  ") or [""])
    else:
        lines.append(ln)

FPS = 10
frames = []  # (image, duration_seconds)


def base():
    img = Image.new("RGB", (W, H), BG)
    d = ImageDraw.Draw(img)
    d.rectangle([0, 0, W, 44], fill=(22, 27, 34))
    d.text((18, 11), "neng@concordium-testnet: ~/neng-verified", font=font, fill=FG)
    for i, c in enumerate([(248, 81, 73), (210, 153, 34), (63, 185, 80)]):
        d.ellipse([W - 110 + i * 32, 13, W - 92 + i * 32, 31], fill=c)
    return img, d


def color_for(line):
    if line.startswith(">>>"):
        return CYAN
    if "badge_valid" in line or '"paid": true' in line or "DEMO COMPLETE" in line or "finalized" in line:
        return GREEN
    if "HTTP 402" in line or "Payment Required" in line:
        return YELLOW
    return FG


# Title card
img, d = base()
d.text((80, 240), "Neng, Verified", font=font_title, fill=(255, 255, 255))
d.text((80, 310), "An accountable AI agent on Concordium", font=font_sub, fill=CYAN)
d.text((80, 360), "CIS-8004 / ERC-8004 Agent Card  •  Verified by Concordium badge", font=font, fill=FG)
d.text((80, 395), "CIS-8 Solana binding  •  x402 micropayments  •  EU AI Act audit trail", font=font, fill=FG)
d.text((80, 470), "Encode x Concordium Trusted Agents Hackathon — testnet demo", font=font, fill=(139, 148, 158))
frames.append((img, 4.0))

# Terminal reveal: show last N lines, one new line every 0.45s (pause longer on STEP lines)
VISIBLE = 26
shown = []
for ln in lines:
    shown.append(ln)
    img, d = base()
    y = 64
    for s in shown[-VISIBLE:]:
        d.text((18, y), s, font=font_b if s.startswith(">>>") else font, fill=color_for(s))
        y += 24
    dur = 1.6 if ln.startswith(">>>") else 0.45
    frames.append((img, dur))

# Hold final frame
frames.append((frames[-1][0], 3.0))

# End card
img, d = base()
d.text((80, 200), "Verified on-chain", font=font_title, fill=(255, 255, 255))
end_lines = [
    ("Agent token (CIS-8004): 1684", GREEN),
    ("Badge: JyP9WgQxCEJGpfUJKYw4c", GREEN),
    ("Owner: 3TqF8oajFNvenohvKuayaFaN72sd3CLtFRVUPfrdpPWGDkEK4C", FG),
    ("", FG),
    ("Verify: agent-registry-mcp.concordium.com/v1/check-badge/JyP9WgQxCEJGpfUJKYw4c", CYAN),
    ("Code:   github.com/dzatm/neng-verified", CYAN),
    ("Explorer: testnet.ccdscan.io", CYAN),
]
y = 290
for t, c in end_lines:
    d.text((80, y), t, font=font, fill=c)
    y += 34
frames.append((img, 6.0))

# Write frames + concat list
concat = []
total = 0.0
for i, (img, dur) in enumerate(frames):
    p = f"{OUT_DIR}/f{i:04d}.png"
    img.save(p)
    concat.append(f"file '{p}'\nduration {dur}")
    total += dur
concat.append(f"file '{OUT_DIR}/f{len(frames)-1:04d}.png'")
open("/tmp/concat.txt", "w").write("\n".join(concat))
print(f"{len(frames)} frames, total {total:.1f}s")

subprocess.run(
    [
        "ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", "/tmp/concat.txt",
        "-vf", f"fps={FPS},format=yuv420p", "-c:v", "libx264", "-r", str(FPS),
        "/tmp/neng-verified-demo.mp4",
    ],
    check=True,
    capture_output=True,
)
print("wrote /tmp/neng-verified-demo.mp4")
