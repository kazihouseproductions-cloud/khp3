// Protected frames get only the document and operations of the current session.
// The standalone preview's device and cloud clients are excluded at build time.
export { b64, unb64 } from "../../studio/source/modules/writer/app/encoding";
export { emptyDoc } from "../../studio/source/modules/writer/app/empty";

export class APIError extends Error {
  constructor(public status:number, message:string) { super(message) }
}
export function sampleDoc(): never { throw new Error("Open a Portal file."); }
export function deviceFiles() { return Promise.resolve(parent.qStudio.scripts()); }
export async function loadDeviceFile(key:string) {
  if (key === "device-" + parent.qStudio.documentKey) return window.boardDoc;
  throw new Error("Open the file from Portal to check access.");
}
export const saveDeviceFile = () => parent.qStudio.flush();
export function checkpointDevice() { return parent.qStudio.revisions(); }
export function listDeviceVersions() { return parent.qStudio.revisions(); }
export const nameDeviceVersion = checkpointDevice;
export const restoreDeviceVersion = checkpointDevice;
export const readDeviceVersion = checkpointDevice;
export async function api(): Promise<never> {
  throw new APIError(409, "Use Portal to manage access to this file.");
}
export const connectScript = api;
export const createCloudCopy = api;
