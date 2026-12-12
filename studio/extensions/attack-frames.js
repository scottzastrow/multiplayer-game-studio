// Decode bounded, indexed GIF frames into a single RGBA atlas for Play and ZIP export.
// No executable content, URL loading, DOM or platform-specific image codecs.
export function attackFrames(bytes) {
  let pos = 0;
  function check(value) {
    if (!value)
      throw new TypeError(
        "Invalid or oversized Attack GIF. Use a shorter clip that fits a 2048 × 2048 sprite sheet.",
      );
  }
  function take(n) {
    check(pos + n <= bytes.length);
    const part = bytes.subarray(pos, pos + n);
    pos += n;
    return part;
  }
  function byte() {
    return take(1)[0];
  }
  function word() {
    return byte() + 256 * byte();
  }
  function blocks() {
    const parts = [];
    let n,
      total = 0;
    while ((n = byte())) {
      parts.push(take(n));
      total += n;
    }
    const all = new Uint8Array(total);
    let start = 0;
    for (const part of parts) {
      all.set(part, start);
      start += part.length;
    }
    return all;
  }
  function table(flags) {
    return flags & 128 ? take(3 * (2 << (flags & 7))) : null;
  }
  function pixels(length) {
    const min = byte();
    check(min >= 2 && min <= 8);
    const data = blocks(),
      clear = 1 << min,
      end = clear + 1;
    const prefix = new Uint16Array(4096),
      suffix = new Uint8Array(4096),
      stack = new Uint8Array(4097);
    let next = end + 1,
      size = min + 1,
      old = -1,
      first = 0,
      bit = 0,
      i = 0;
    const out = new Uint8Array(length);
    while (i < length) {
      check(bit + size <= data.length * 8);
      const b = bit >> 3;
      let code = ((data[b] | (data[b + 1] << 8) | (data[b + 2] << 16)) >> (bit & 7)) & ((1 << size) - 1);
      bit += size;
      if (code === clear) {
        size = min + 1;
        next = end + 1;
        old = -1;
        continue;
      }
      check(code !== end && code <= next && (old >= 0 || code < clear));
      const incoming = code;
      let count = 0;
      if (code === next) {
        stack[count++] = first;
        code = old;
      }
      while (code >= clear) {
        check(code < next && count < 4096);
        stack[count++] = suffix[code];
        code = prefix[code];
      }
      first = code;
      stack[count++] = first;
      check(i + count <= length);
      while (count) out[i++] = stack[--count];
      if (old >= 0 && next < 4096) {
        prefix[next] = old;
        suffix[next++] = first;
        if (next === 1 << size && size < 12) size++;
      }
      old = incoming;
    }
    return out;
  }
  check(bytes.length <= 4194304 && ["GIF87a", "GIF89a"].includes(String.fromCharCode(...take(6))));
  const w = word(),
    h = word(),
    flags = byte();
  take(2);
  check(w && h && w <= 2048 && h <= 2048);
  const global = table(flags),
    frames = [],
    delays = [],
    canvas = new Uint8Array(w * h * 4);
  const maxCols = Math.floor(2048 / w);
  let transparent = -1,
    disposal = 0,
    delay = 100;
  for (let tag = byte(); tag !== 59; tag = byte()) {
    if (tag === 33) {
      if (byte() === 249) {
        check(byte() === 4);
        const ctrl = byte();
        disposal = (ctrl >> 2) & 7;
        delay = word() * 10 || 100;
        const index = byte();
        transparent = ctrl & 1 ? index : -1;
        check(byte() === 0);
      } else blocks();
      continue;
    }
    check(tag === 44 && frames.length < 256 && frames.length < maxCols * Math.floor(2048 / h));
    const left = word(),
      top = word(),
      width = word(),
      height = word(),
      packed = byte();
    check(width && height && left + width <= w && top + height <= h);
    const palette = table(packed) ?? global;
    check(palette);
    const data = pixels(width * height),
      prev = disposal === 3 ? canvas.slice() : null;
    let k = 0;
    for (const [start, step] of packed & 64
      ? [
          [0, 8],
          [4, 8],
          [2, 4],
          [1, 2],
        ]
      : [[0, 1]]) {
      for (let y = start; y < height; y += step)
        for (let x = 0; x < width; x++) {
          const index = data[k++];
          if (index === transparent) continue;
          const offset = ((top + y) * w + left + x) * 4;
          check(index * 3 + 2 < palette.length);
          canvas[offset] = palette[index * 3];
          canvas[offset + 1] = palette[index * 3 + 1];
          canvas[offset + 2] = palette[index * 3 + 2];
          canvas[offset + 3] = 255;
        }
    }
    frames.push(canvas.slice());
    delays.push(delay);
    if (prev) canvas.set(prev);
    else if (disposal === 2)
      for (let y = top; y < top + height; y++)
        canvas.fill(0, (y * w + left) * 4, (y * w + left + width) * 4);
    transparent = -1;
    disposal = 0;
    delay = 100;
  }
  check(frames.length >= 2 && pos === bytes.length);
  const columns = Math.min(maxCols, frames.length),
    width = columns * w,
    height = Math.ceil(frames.length / columns) * h;
  const data = new Uint8ClampedArray(width * height * 4);
  frames.forEach((frame, i) => {
    for (let y = 0; y < h; y++)
      data.set(
        frame.subarray(y * w * 4, (y + 1) * w * 4),
        ((Math.floor(i / columns) * h + y) * width + (i % columns) * w) * 4,
      );
  });
  return { width, height, data, sheet: { columns, delays } };
}
