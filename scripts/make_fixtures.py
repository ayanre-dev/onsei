"""Generate ID3 tag fixtures for src/chapters/__tests__/fixtures with mutagen.

Uses an independent ID3 implementation so the parser isn't tested against itself.
Nothing is downloaded. Run:  pip install mutagen && python scripts/make_fixtures.py
"""
import io
import os

from mutagen.id3 import CHAP, CTOC, ID3, TIT2, CTOCFlags, Encoding

OUT = os.path.join(os.path.dirname(__file__), "..", "src", "chapters", "__tests__", "fixtures")
os.makedirs(OUT, exist_ok=True)

CHAPTERS = [
    ("ch0", 0, 60_000, "Intro"),
    ("ch1", 60_000, 1_800_000, "第一章 はじまり"),  # non-Latin title
    ("ch2", 1_800_000, 3_600_000, "Part Two"),
]


def tag_bytes(version, encoding, chapters=CHAPTERS, shuffle=False):
    tag = ID3()
    tag.add(TIT2(encoding=encoding, text=["Fixture"]))
    items = list(chapters)
    if shuffle:
        items = list(reversed(items))
    for cid, start, end, title in items:
        tag.add(CHAP(element_id=cid, start_time=start, end_time=end,
                     sub_frames=[TIT2(encoding=encoding, text=[title])]))
    tag.add(CTOC(element_id="toc", flags=CTOCFlags.TOP_LEVEL | CTOCFlags.ORDERED,
                 child_element_ids=[c[0] for c in chapters], sub_frames=[]))
    buf = io.BytesIO()
    tag.save(buf, v2_version=version, padding=lambda info: 64)
    return buf.getvalue()


def write(name, data):
    with open(os.path.join(OUT, name), "wb") as f:
        f.write(data)
    print(name, len(data))


write("v23-utf16.bin", tag_bytes(3, Encoding.UTF16))
write("v24-utf8.bin", tag_bytes(4, Encoding.UTF8))
write("v24-utf16be.bin", tag_bytes(4, Encoding.UTF16BE))
write("v23-latin1-shuffled.bin", tag_bytes(3, Encoding.LATIN1,
      chapters=[c[:3] + ("Chapter " + str(i),) for i, c in enumerate(CHAPTERS)], shuffle=True))
write("no-chapters.bin", tag_bytes(4, Encoding.UTF8, chapters=[]))
# A file without an ID3 tag starts straight with an MPEG frame sync.
write("no-tag.bin", bytes([0xFF, 0xFB, 0x90, 0x64, 0, 0, 0, 0, 0, 0]))
# Truncated: valid header claiming more bytes than present.
full = tag_bytes(4, Encoding.UTF8)
write("truncated.bin", full[: len(full) // 2])
