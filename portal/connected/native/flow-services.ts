// SceneFlow receives its session from the Portal. Standalone service
// discovery and account storage must never run inside the protected frame.
export const backendEnabled = false;
export const serverApi = undefined;
export const appUrl = () => parent.location.href;
const unavailable = () => { throw new Error("Open the file's sharing controls in Portal."); };
export const createPlatformClient = () => ({
  subscribe: () => () => {},
  getStatus: () => 'connected',
  registerFeedbackSource: unavailable,
  publishFeedback: unavailable,
  syncFeedbackTasks: unavailable,
  replyToFeedback: unavailable,
});
export class MediaProcessingPending extends Error {}
export class MediaUploadCancellationError extends Error {}
export class MediaUploadCancelled extends Error {}
export const getItemMedia = unavailable;
export const uploadItemMedia = unavailable;
export const waitForMedia = unavailable;
export const confirmMediaAttached = unavailable;
export class ApiError extends Error {}
export const errorText = (e: Error) => e.message;
