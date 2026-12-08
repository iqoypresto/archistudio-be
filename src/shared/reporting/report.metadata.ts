import { normalizePhotoTakenAt } from "./report.photo-time.js";
import type { ReportPhotoInput } from "./report.type.js";

/** Normalizes optional EXIF time before storing the photo relation. */
export async function enrichReportPhotoMetadata(
  photos: ReportPhotoInput[] | undefined,
  projectTimeZone: string,
): Promise<ReportPhotoInput[] | undefined> {
  if (!photos) return undefined;
  return photos.map((photo) => ({
    ...photo,
    takenAt: normalizePhotoTakenAt(photo.takenAt, projectTimeZone)?.toISOString() ?? null,
  }));
}
