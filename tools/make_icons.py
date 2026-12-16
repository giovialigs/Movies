"""Uygulama ikonlarını (PNG) bağımlılık olmadan üretir: koyu zemin üzerinde sarı film şeridi + yıldız."""
import math
import os
import struct
import zlib

BG = (17, 19, 24)
FG = (245, 197, 24)


def in_star(x, y, cx, cy, r_out, r_in):
    ang = math.atan2(y - cy, x - cx) + math.pi / 2
    d = math.hypot(x - cx, y - cy)
    sector = (2 * math.pi) / 5
    a = (ang % sector) - sector / 2
    # yıldızın bu açıdaki sınır yarıçapı (iç ve dış köşe arasında doğrusal kenar)
    t = abs(a) / (sector / 2)
    p1 = (r_out, 0.0)
    p2 = (r_in * math.cos(sector / 2), r_in * math.sin(sector / 2))
    # kenar ile ışının kesişimi
    dx, dy = p2[0] - p1[0], p2[1] - p1[1]
    ca, sa = math.cos(abs(a)), math.sin(abs(a))
    denom = ca * dy - sa * dx
    if denom == 0:
        return d <= r_out
    s = (p1[0] * dy - p1[1] * dx) / denom
    return d <= s


def pixel(x, y, n):
    u, v = x / n, y / n
    # film şeridi: üst ve alt bantlar, delikli
    band = 0.16
    if v < band or v > 1 - band:
        hole_w, hole_h = 0.07, 0.06
        cell = 0.125
        lx = (u % cell) / cell
        in_hole = 0.3 < lx < 0.3 + hole_w / cell and (
            abs(v - band / 2) < hole_h / 2 or abs(v - (1 - band / 2)) < hole_h / 2)
        return BG if in_hole else FG
    if in_star(u, v, 0.5, 0.52, 0.27, 0.11):
        return FG
    return BG


def png(n, path):
    rows = []
    ss = 3  # süper örnekleme ile yumuşak kenar
    for y in range(n):
        row = bytearray([0])
        for x in range(n):
            acc = [0, 0, 0]
            for sy in range(ss):
                for sx in range(ss):
                    c = pixel((x + (sx + .5) / ss) * 1.0, (y + (sy + .5) / ss) * 1.0, n)
                    for i in range(3):
                        acc[i] += c[i]
            row += bytes(a // (ss * ss) for a in acc)
        rows.append(bytes(row))
    raw = b''.join(rows)

    def chunk(t, d):
        return struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d) & 0xffffffff)

    data = (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', n, n, 8, 2, 0, 0, 0))
            + chunk(b'IDAT', zlib.compress(raw, 9)) + chunk(b'IEND', b''))
    with open(path, 'wb') as f:
        f.write(data)


if __name__ == '__main__':
    out = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'icons')
    os.makedirs(out, exist_ok=True)
    for size in (180, 192, 512):
        png(size, os.path.join(out, f'icon-{size}.png'))
        print('icon', size)
