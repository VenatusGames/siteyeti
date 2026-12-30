import {createHash} from "node:crypto";
import {isPreview} from "../welcome/format.js";

export const digest = bytes => createHash("sha256").update(bytes).digest("hex");

// Keep the access version stable for edits. Only the encrypted SYD2 payload
// goes to browsers. Every revision still gets its own cache-busting URL.
export function packageInfo(bytes) {
  const pinned = bytes.subarray(0,4).toString("utf8") === "SYD3";
  const payload = pinned ? bytes.subarray(20) : bytes;
  const hash = digest(payload).slice(0,16);
  const version = pinned ? bytes.subarray(4,20).toString("utf8") : hash;
  if (!/^[0-9a-f]{16}$/.test(version) || !isPreview(payload)) throw Error("Invalid demo package.");
  return {payload, version, hash};
}

export function pinVersion(version, payload) {
  if (!isPreview(payload) || !/^[0-9a-f]{16}$/.test(version)) throw Error("Invalid demo revision.");
  return Buffer.concat([Buffer.from("SYD3" + version),payload]);
}
