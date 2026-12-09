// Remove only loop application extensions; source bytes and frame timing stay intact.
export function oneWingbeat(source) {
  const bytes = Uint8Array.from(atob(source.split(",")[1]), character => character.charCodeAt(0));
  let offset = 13 + (bytes[10] & 0x80 ? 3 * (1 << ((bytes[10] & 7) + 1)) : 0);
  const chunks = [bytes.slice(0, offset)];
  let durationMs = 0, delay = 100;
  const blocks = () => {
    while (offset < bytes.length) {
      const length = bytes[offset++];
      if (!length) return;
      offset += length;
    }
    throw new Error("Jump / Flap GIF has incomplete frame data.");
  };
  while (offset < bytes.length) {
    const start = offset, marker = bytes[offset++];
    if (marker === 0x3b) { chunks.push(bytes.slice(start, offset)); break; }
    let loop = false;
    if (marker === 0x21) {
      const extension = bytes[offset++];
      if (extension === 0xf9) {
        const hundredths = bytes[offset + 2] | bytes[offset + 3] << 8;
        delay = hundredths < 2 ? 100 : hundredths * 10;
      }
      if (extension === 0xff) {
        const name = String.fromCharCode(...bytes.slice(offset + 1, offset + 12));
        loop = name === "NETSCAPE2.0" || name === "ANIMEXTS1.0";
      }
      blocks();
    } else if (marker === 0x2c) {
      const flags = bytes[offset + 8];
      offset += 9 + (flags & 0x80 ? 3 * (1 << ((flags & 7) + 1)) : 0);
      offset++;
      blocks();
      durationMs += delay;
      delay = 100;
    } else throw new Error("Jump / Flap GIF has invalid frame data.");
    if (!loop) chunks.push(bytes.slice(start, offset));
  }
  if (!durationMs) throw new Error("Jump / Flap GIF contains no frames.");
  return { blob: new Blob(chunks, { type: "image/gif" }), durationMs,
    ticks: Math.ceil(durationMs * 30 / 1000) };
}

export function playerWingbeat(design, artwork, playerIndex = 0) {
  const sprites = playerIndex === 1 ? design.player2Sprites ?? design.playerSprites : design.playerSprites;
  if (!sprites?.flap) return null;
  const image = artwork?.imported[sprites.flap];
  if (!image) throw new Error("Assigned Jump / Flap artwork is missing; reopen the project before Play.");
  return oneWingbeat(image.src);
}
