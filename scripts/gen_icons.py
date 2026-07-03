"""
生成Chrome扩展图标 — 简单的纯色方块 + "N" 文字
生成 16x16, 48x48, 128x128 三个尺寸的 PNG
"""
import struct
import zlib

def create_png(width, height, pixels):
    """创建最小PNG文件。pixels是RGBA字节列表，每行从左到右。"""
    def chunk(ctype, data):
        c = ctype + data
        return struct.pack('>I', len(data)) + c + struct.pack('>I', zlib.crc32(c) & 0xffffffff)
    
    # IHDR
    ihdr = struct.pack('>IIBBBBB', width, height, 8, 6, 0, 0, 0)
    
    # IDAT
    raw = b''
    for y in range(height):
        raw += b'\x00'  # filter none
        for x in range(width):
            idx = (y * width + x) * 4
            raw += bytes(pixels[idx:idx+4])
    
    idat = zlib.compress(raw)
    
    return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', ihdr) + chunk(b'IDAT', idat) + chunk(b'IEND', b'')

def make_icon(size):
    """创建紫色圆角方形 + 白色 N 字母图标"""
    pixels = []
    color_bg = (79, 70, 229, 255)   # #4f46e5
    color_fg = (255, 255, 255, 255)
    margin = max(1, size // 8)
    radius = max(2, size // 6)
    
    for y in range(size):
        for x in range(size):
            # 圆角矩形检测
            in_rect = True
            if x < margin or x >= size - margin:
                in_rect = False
            if y < margin or y >= size - margin:
                in_rect = False
            # 四角圆化
            for cx, cy in [(margin + radius, margin + radius),
                           (size - margin - radius, margin + radius),
                           (margin + radius, size - margin - radius),
                           (size - margin - radius, size - margin - radius)]:
                if x < margin + radius and y < margin + radius:
                    d = ((x - cx)**2 + (y - cy)**2) ** 0.5
                    if d > radius:
                        in_rect = False
                elif x >= size - margin - radius and y < margin + radius:
                    d = ((x - cx)**2 + (y - cy)**2) ** 0.5
                    if d > radius:
                        in_rect = False
                elif x < margin + radius and y >= size - margin - radius:
                    d = ((x - cx)**2 + (y - cy)**2) ** 0.5
                    if d > radius:
                        in_rect = False
                elif x >= size - margin - radius and y >= size - margin - radius:
                    d = ((x - cx)**2 + (y - cy)**2) ** 0.5
                    if d > radius:
                        in_rect = False
            
            if in_rect:
                pixels.extend(color_bg)
            else:
                pixels.extend((0, 0, 0, 0))  # 透明
    
    return bytes(pixels)

# 生成各尺寸
for s in [16, 48, 128]:
    px = make_icon(s)
    png_data = create_png(s, s, px)
    path = f'icons/icon{s}.png'
    with open(path, 'wb') as f:
        f.write(png_data)
    print(f'Generated {path} ({len(png_data)} bytes)')

print('Done!')
