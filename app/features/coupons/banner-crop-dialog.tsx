import { useEffect, useMemo, useState } from "react";
import Cropper, { type Area } from "react-easy-crop";
import { ZoomIn, ZoomOut } from "lucide-react";

import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import { Slider } from "~/components/ui/slider";
import { Spinner } from "~/components/ui/spinner";

import {
  BANNER_ASPECT_RATIO,
  BANNER_MIN_WIDTH,
  BANNER_RECOMMENDED_SIZE,
  cropImageToBanner,
} from "./banner-image";

interface BannerCropDialogProps {
  /** The image to crop; the dialog is open while this is set. */
  file: File | null;
  onCancel: () => void;
  onCropped: (file: File) => void;
}

export function BannerCropDialog({
  file,
  onCancel,
  onCropped,
}: BannerCropDialogProps) {
  const imageUrl = useMemo(
    () => (file ? URL.createObjectURL(file) : null),
    [file],
  );
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [area, setArea] = useState<Area | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    setCrop({ x: 0, y: 0 });
    setZoom(1);
    setArea(null);
    return () => {
      if (imageUrl) URL.revokeObjectURL(imageUrl);
    };
  }, [imageUrl]);

  const isTooSmall = !!area && area.width < BANNER_MIN_WIDTH;

  const handleApply = async () => {
    if (!file || !area || isTooSmall) return;
    setIsSaving(true);
    try {
      onCropped(await cropImageToBanner(file, area));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Dialog open={!!file} onOpenChange={(open) => !open && onCancel()}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Crop banner image</DialogTitle>
          <DialogDescription>
            Banners are {BANNER_ASPECT_RATIO}:1. Drag to position the image and
            zoom to choose what's shown in the app.
          </DialogDescription>
        </DialogHeader>

        <div className="relative h-80 w-full overflow-hidden rounded-lg bg-muted">
          {imageUrl && (
            <Cropper
              image={imageUrl}
              crop={crop}
              zoom={zoom}
              aspect={BANNER_ASPECT_RATIO}
              onCropChange={setCrop}
              onZoomChange={setZoom}
              onCropComplete={(_, pixels) => setArea(pixels)}
              objectFit="contain"
              showGrid
            />
          )}
        </div>

        <div className="flex items-center gap-3">
          <ZoomOut className="size-4 text-muted-foreground" />
          <Slider
            value={[zoom]}
            min={1}
            max={3}
            step={0.01}
            onValueChange={([value]) => setZoom(value)}
            aria-label="Zoom"
          />
          <ZoomIn className="size-4 text-muted-foreground" />
        </div>

        <p
          className={
            isTooSmall
              ? "text-sm text-destructive"
              : "text-xs text-muted-foreground"
          }
        >
          {isTooSmall
            ? `The selected area is only ${Math.round(area!.width)}px wide. Zoom out: banners need at least ${BANNER_MIN_WIDTH}px of the original image.`
            : `Saved as ${BANNER_RECOMMENDED_SIZE.width}×${BANNER_RECOMMENDED_SIZE.height}px.`}
        </p>

        <DialogFooter>
          <Button type="button" variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
          <Button
            type="button"
            onClick={handleApply}
            disabled={!area || isTooSmall || isSaving}
          >
            {isSaving && <Spinner />}
            Crop & use image
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
