import { type MediaKind, uploadItemMedia } from "@khp/platform/media-client";

export async function uploadSceneFile(
  file: File,
  options: {
    projectId: string;
    revision: number;
    actorId: string;
    kind: MediaKind;
    targetId?: string;
    signal?: AbortSignal;
    progress?: (message: string) => void;
  },
) {
  const asset = await uploadItemMedia(
    options.projectId,
    options.kind,
    file,
    options.revision,
    options.targetId,
    options.signal,
    options.actorId,
    options.progress,
  );
  return {
    mediaId: asset.assetVersionId,
    thumbnail: asset.thumbnailUrl ?? "",
    duration: asset.metadata.duration,
    width: asset.metadata.width,
    height: asset.metadata.height,
  };
}
