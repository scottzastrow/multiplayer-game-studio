// Optional visual masters are paired by the imported heat image's SHA-256.
// URLs are resolved at build time. Never accept arbitrary URLs from a level.
const masters = import.meta.env ? import.meta.glob("../panoramas/asset-*.webm",
  { eager: true, query: "?url", import: "default" }) : {};

export function hasVisualMaster(id) {
  return Boolean(masters[`../panoramas/${id}.webm`]);
}

// The simulation picks the frame. A muted, paused decoder seeks ahead a few
// frames. Never display a stale eruption when seeking or crossing the loop.
export async function openVisualMaster(id, animation) {
  const src = masters[`../panoramas/${id}.webm`];
  if (!src) return null;
  const video = document.createElement("video");
  video.preload = "auto";
  video.muted = true;
  video.playsInline = true;
  const wait = (event, start) => new Promise((resolve, reject) => {
    const timer = setTimeout(fail, 5000);
    function finish() {
      clearTimeout(timer);
      video.removeEventListener(event, done);
      video.removeEventListener("error", fail);
    }
    function done() { finish(); resolve(); }
    function fail() { finish(); reject(new Error("Could not decode the visual master.")); }
    video.addEventListener(event, done);
    video.addEventListener("error", fail);
    start();
  });
  await wait("loadeddata", () => { video.src = src; });
  const { videoWidth: width, videoHeight: height } = video;
  const frames = animation.frames;
  let duration = 0;
  const times = frames.map(frame => {
    duration += frame.duration;
    return duration - frame.duration / 2;
  });
  if (!width || !height || width * height > 4096 * 1024 ||
      width * frames[0].height !== height * frames[0].width ||
      !Number.isFinite(video.duration) || Math.abs(duration - video.duration) > 0.02) {
    throw new Error("The visual master must match the heat animation's aspect ratio and duration.");
  }
  const cache = new Map();
  let wanted = [], working = false, failed = false, redraw;
  async function fill() {
    if (working || failed) return;
    working = true;
    try {
      while (wanted.some(index => !cache.has(index))) {
        const index = wanted.find(index => !cache.has(index));
        await wait("seeked", () => { video.currentTime = times[index]; });
        const image = await createImageBitmap(video);
        if (!wanted.includes(index)) { image.close(); continue; }
        cache.set(index, image);
        if (index === wanted[0]) redraw?.();
      }
    } catch (error) {
      failed = true;
      console.warn("Using the GIF for scenery.", error);
      redraw?.();
    } finally { working = false; }
  }
  function frame(index, refresh) {
    redraw = refresh;
    if (wanted[0] !== index) {
      wanted = Array.from({ length: Math.min(5, times.length) }, (_, i) => (index + i) % times.length);
      for (const [key, bitmap] of cache) {
        if (!wanted.includes(key)) { bitmap.close(); cache.delete(key); }
      }
      void fill();
    }
    return cache.get(index);
  }
  return { width, height, frame, get failed() { return failed; } };
}
