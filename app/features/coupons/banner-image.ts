/**
 * Offer banners are shown in the mobile app's home carousel as full-width
 * cards with this exact shape (width / height). Keep in sync with
 * BANNER_ASPECT_RATIO in velorent-native's home-ads-carousel.tsx.
 */
export const BANNER_ASPECT_RATIO = 2.4;
export const BANNER_RECOMMENDED_SIZE = { width: 1200, height: 500 };
export const BANNER_MIN_WIDTH = 960;
/** Allowed relative difference from the target ratio (2%). */
const RATIO_TOLERANCE = 0.02;

export function getImageSize(
  file: File,
): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      resolve({ width: image.naturalWidth, height: image.naturalHeight });
      URL.revokeObjectURL(url);
    };
    image.onerror = () => {
      reject(new Error("Could not read this image"));
      URL.revokeObjectURL(url);
    };
    image.src = url;
  });
}

export type BannerCheck =
  | { status: "ok" }
  /** Wrong shape, but large enough to crop a banner out of. */
  | { status: "needs-crop" }
  | { status: "error"; message: string };

export async function checkBannerImage(file: File): Promise<BannerCheck> {
  let size: { width: number; height: number };
  try {
    size = await getImageSize(file);
  } catch {
    return {
      status: "error",
      message: "Could not read this image. Please upload a PNG or JPG.",
    };
  }

  const { width, height } = size;
  // Widest 2.4:1 area that fits inside the image.
  const maxCropWidth = Math.min(width, height * BANNER_ASPECT_RATIO);
  if (maxCropWidth < BANNER_MIN_WIDTH) {
    const { width: recWidth, height: recHeight } = BANNER_RECOMMENDED_SIZE;
    return {
      status: "error",
      message: `Image is ${width}×${height}, too small for a banner. Use an image at least ${BANNER_MIN_WIDTH}px wide at ${BANNER_ASPECT_RATIO}:1, e.g. ${recWidth}×${recHeight}.`,
    };
  }

  const ratio = width / height;
  if (Math.abs(ratio - BANNER_ASPECT_RATIO) / BANNER_ASPECT_RATIO > RATIO_TOLERANCE) {
    return { status: "needs-crop" };
  }

  return { status: "ok" };
}

/**
 * Cut `area` (in source pixels) out of the image and scale it to the
 * recommended banner size. Keeps PNG as PNG; everything else becomes JPEG.
 */
export async function cropImageToBanner(
  file: File,
  area: { x: number; y: number; width: number; height: number },
): Promise<File> {
  const url = URL.createObjectURL(file);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("Could not read this image"));
      img.src = url;
    });

    const { width, height } = BANNER_RECOMMENDED_SIZE;
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas is not supported");
    context.imageSmoothingQuality = "high";
    context.drawImage(
      image,
      area.x,
      area.y,
      area.width,
      area.height,
      0,
      0,
      width,
      height,
    );

    const type = file.type === "image/png" ? "image/png" : "image/jpeg";
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (result) =>
          result ? resolve(result) : reject(new Error("Could not crop image")),
        type,
        0.92,
      ),
    );

    const baseName = file.name.replace(/\.[^.]+$/, "");
    const extension = type === "image/png" ? "png" : "jpg";
    return new File([blob], `${baseName}-banner.${extension}`, { type });
  } finally {
    URL.revokeObjectURL(url);
  }
}
