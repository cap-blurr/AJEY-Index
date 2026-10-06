import Image, { type ImageProps, type StaticImageData } from "next/image";
import { images, type ImageName } from "@/lib/landing/images.gen";
import s from "./picture.module.css";

type Props = Omit<ImageProps, "src" | "srcSet" | "loader" | "unoptimized" | "sizes"> & {
  /** The static import of the master photo: it supplies the dimensions, the blur placeholder and the fallback for browsers without AVIF or WebP. */
  src: StaticImageData;
  /** The pre-rendered set in public/landing/v (scripts/build-images.mjs). */
  set: ImageName;
  sizes: string;
};

function srcSet(set: ImageName, ext: "avif" | "webp"): string {
  const { hash, widths } = images[set];
  return widths.map((width) => `/landing/v/${set}.${hash}-${width}.${ext} ${width}w`).join(", ");
}

/**
 * A landing photo served as plain, immutable AVIF/WebP files instead of through the image optimizer,
 * so no visitor waits for a cold transformation. The <img> keeps next/image's placeholder and lazy
 * loading; the browser picks the format and width from the <source>s.
 */
export function Picture({ set, sizes, alt, ...rest }: Props) {
  return (
    <picture className={s.picture}>
      <source type="image/avif" srcSet={srcSet(set, "avif")} sizes={sizes} />
      <source type="image/webp" srcSet={srcSet(set, "webp")} sizes={sizes} />
      <Image {...rest} alt={alt} sizes={sizes} unoptimized />
    </picture>
  );
}
