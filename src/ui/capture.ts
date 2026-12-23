import { save, stamp } from "./recorder";

/** A PNG of the scene without the panels. Must run straight after a frame is drawn, while its pixels still exist. */
export const screenshot = (canvas: HTMLCanvasElement) => new Promise<boolean>((done) => canvas.toBlob((b) => { if (b) save(b, `tour-of-tampa-bay-${stamp()}.png`); done(!!b); }, "image/png"));

const TYPES = ["video/mp4;codecs=avc1.640034", "video/mp4", "video/webm;codecs=vp9", "video/webm"];
/** Records this tab with its panels. Video goes to disk as it is made, so a long ride does not fill the memory. */
export class ScreenRecorder {
  private rec: MediaRecorder | null = null; private starting = false;
  constructor(private canvas: HTMLCanvasElement, private changed: (on: boolean, note: string) => void) {}
  get on() { return this.rec !== null; }
  async toggle() {
    if (this.rec) { this.rec.stop(); return; }
    if (this.starting) return; this.starting = true;
    try {
      const video = { frameRate: 60, width: { ideal: 1920 }, height: { ideal: 1080 } }, m = navigator.mediaDevices;
      const stream = m?.getDisplayMedia ? await m.getDisplayMedia({ video, audio: false, preferCurrentTab: true } as DisplayMediaStreamOptions) : this.canvas.captureStream(60);
      const type = TYPES.find((t) => MediaRecorder.isTypeSupported(t))!, ext = type.includes("mp4") ? "mp4" : "webm", name = `tour-of-tampa-bay-${stamp()}.${ext}`;
      const dir = await navigator.storage.getDirectory(); for await (const k of (dir as unknown as { keys(): AsyncIterable<string> }).keys()) if (k.startsWith("clip-")) await dir.removeEntry(k).catch(() => {});
      const file = await dir.getFileHandle(`clip-${Date.now()}`, { create: true }), out = await file.createWritable(), rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 14e6 }); let queue: Promise<unknown> = Promise.resolve(), failed = false;
      rec.ondataavailable = (e) => { if (e.data.size) queue = queue.then(() => out.write(e.data)).catch(() => { failed = true; if (rec.state !== "inactive") rec.stop(); }); };
      rec.onstop = async () => { this.rec = null; stream.getTracks().forEach((t) => t.stop()); await queue; try { await out.close(); save(await file.getFile(), name); this.changed(false, failed ? "The disk filled up. Saved what there was." : "Saved to Downloads"); } catch { this.changed(false, "The recording could not be saved"); } };
      stream.getVideoTracks()[0].onended = () => { if (rec.state !== "inactive") rec.stop(); };
      rec.start(2000); this.rec = rec; this.changed(true, "Press R again to stop");
    } catch (e) { if ((e as Error).name !== "NotAllowedError") { console.error(e); this.changed(false, "Recording did not start"); } }
    finally { this.starting = false; }
  }
}
