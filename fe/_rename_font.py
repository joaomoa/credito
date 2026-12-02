"""Rename Tinos TTFs to Times New Roman PostScript names so embedded font lists
match what the original payslip/contract-style documents carry."""
from fontTools.ttLib import TTFont

JOBS = [
    ('Tinos-Regular.ttf', 'TimesNewRomanPSMT.ttf', 'TimesNewRomanPSMT', 'Times New Roman', 'Regular', 'Times New Roman'),
    ('Tinos-Bold.ttf', 'TimesNewRomanPS-BoldMT.ttf', 'TimesNewRomanPS-BoldMT', 'Times New Roman Bold', 'Bold', 'Times New Roman'),
]

for src, dst, psname, fullname, subfamily, family in JOBS:
    font = TTFont(src)
    name = font['name']
    def set_name(nid, value):
        name.setName(value, nid, 3, 1, 0x409)  # windows
        name.setName(value, nid, 1, 0, 0)      # mac
    set_name(1, family)
    set_name(2, subfamily)
    set_name(3, psname)
    set_name(4, fullname)
    set_name(6, psname)
    set_name(16, family)
    set_name(17, subfamily)
    font.save(dst)
    print(dst, 'ok')
