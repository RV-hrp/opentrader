/*
 * Demo build stand-in for `@tauri-apps/api/core`.
 * Uses server-demo.ts (sample data, no network).
 */
import { call } from "./server-demo";
import { deleteImage, NOTE_MAX_BYTES, readImage, saveImage } from "./images";
import { localSeriesCommands } from "./local-series";

export * from "../../node_modules/@tauri-apps/api/core.js";

type Args = Record<string, unknown>;

const LOCAL: Record<string, (args: Args) => Promise<unknown>> = {
  open_snapshot: async (a) => {
    const bin = atob(String(a.pngBase64 ?? ""));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const url = URL.createObjectURL(new Blob([bytes], { type: "image/png" }));
    if (!window.open(url, "_blank")) throw "the browser blocked the new tab";
    return null;
  },
  save_drawing_image: (a) => saveImage(String(a.dataBase64 ?? ""), String(a.ext ?? "")),
  read_drawing_image: (a) => readImage(String(a.name ?? "")),
  save_note_image: (a) => saveImage(String(a.dataBase64 ?? ""), String(a.ext ?? ""), NOTE_MAX_BYTES),
  read_note_image: (a) => readImage(String(a.name ?? "")),
  delete_note_image: (a) => deleteImage(String(a.name ?? "")),
  ...localSeriesCommands,
};

export async function invoke<T>(cmd: string, args: Args = {}): Promise<T> {
  const local = LOCAL[cmd];
  return (await (local ? local(args) : call(cmd, args))) as T;
}
