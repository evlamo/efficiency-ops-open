import { ImagePlus } from "lucide-react";
import { useState } from "react";
import type { Field } from "../../core/fields.ts";
import { Button } from "./button.tsx";
import type { InputProps } from "./control.tsx";

/** The longest side to try, sharpest first. Small print on a receipt needs the first ones. */
const SIDES = [1600, 1200, 900, 600, 400];
/** 200 KB of picture is this much text. The engine refuses anything larger. */
const MAX_LENGTH = 270_000;

/** Makes a photo small enough to keep, as sharp as fits. */
async function shrink(file: File): Promise<string> {
  const picture = await createImageBitmap(file);
  // Photos become JPEG, which every browser writes. Others may be see-through, which JPEG is not.
  const kind = file.type === "image/jpeg" ? "image/jpeg" : "image/webp";
  const canvas = document.createElement("canvas");
  for (const side of SIDES) {
    const scale = Math.min(1, side / Math.max(picture.width, picture.height));
    canvas.width = Math.max(1, Math.round(picture.width * scale));
    canvas.height = Math.max(1, Math.round(picture.height * scale));
    const pen = canvas.getContext("2d");
    pen?.drawImage(picture, 0, 0, canvas.width, canvas.height);
    let address = canvas.toDataURL(kind, 0.8);
    // Some browsers cannot write WebP and give a large PNG instead.
    if (pen && address.length > MAX_LENGTH && !address.startsWith(`data:${kind}`)) {
      pen.globalCompositeOperation = "destination-over";
      pen.fillStyle = "white";
      pen.fillRect(0, 0, canvas.width, canvas.height);
      address = canvas.toDataURL("image/jpeg", 0.8);
    }
    if (address.length <= MAX_LENGTH) return address;
  }
  throw new Error("Too large even when made small");
}

interface PictureProps {
  field: Field;
  value: string;
  onChange(value: string): void;
  input: InputProps;
}

export function PictureControl({ field, value, onChange, input }: PictureProps) {
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  async function pick(file: File | undefined) {
    if (!file || busy) return;
    setFailed(false);
    setBusy(true);
    try {
      onChange(await shrink(file));
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    // The form reads aria-busy, so it is not sent without the photo.
    <div className="picture" aria-busy={busy}>
      {value && <img src={value} alt={field.label} />}
      <label className="button file">
        <ImagePlus size={18} aria-hidden />
        {value ? "Use another picture" : "Take or choose a picture"}
        <input
          {...input}
          className="unseen"
          type="file"
          accept="image/png,image/jpeg,image/webp"
          onChange={(event) => {
            pick(event.target.files?.[0]);
            // So the same picture can be picked again after Remove.
            event.target.value = "";
          }}
        />
      </label>
      {value && (
        <Button look="quiet" onClick={() => onChange("")}>
          Remove
        </Button>
      )}
      <p className="hint" role="status">
        {busy && "Preparing the picture"}
      </p>
      {failed && <p className="problem">This picture could not be read. Try a PNG or JPEG.</p>}
    </div>
  );
}
