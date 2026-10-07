import Image, { type ImageProps, type StaticImageData } from "next/image";
import { preload } from "react-dom";
import { images, type ImageName } from "@/lib/landing/images.gen";
import s from "./picture.module.css";

type Props = Omit<ImageProps, "src" | "srcSet" | "loader" | "unoptimized" | "sizes" | "priority" | "loading" | "fetchPriority"> & {
  /** The static import of the master photo: it supplies the dimensions, the blur placeholder and the fallback for browsers without AVIF or WebP. */
  src: StaticImageData;
  /** The pre-rendered set in public/landing/v (scripts/build-images.mjs). */
  set: ImageName;
  sizes: string;
  /** For the photo that is the largest thing on the first screen: fetched eagerly at high priority and announced at the top of <head>. */
  priority?: boolean;
};

function url(set: ImageName, width: number, ext: "avif" | "webp"): string {
  return `/landing/v/${set}.${images[set].hash}-${width}.${ext}`;
}

function srcSet(set: ImageName, ext: "avif" | "webp"): string {
  return images[set].widths.map((width) => `${url(set, width, ext)} ${width}w`).join(", ");
}

/**
 * A landing photo served as plain, immutable AVIF/WebP files instead of through the image optimizer,
 * so no visitor waits for a cold transformation. The <img> keeps next/image's placeholder and lazy
 * loading; the browser picks the format and width from the <source>s.
 */
export function Picture({ set, sizes, alt, priority, ...rest }: Props) {
  const avif = srcSet(set, "avif");
  if (priority) {
    // Rendered as <link rel="preload" as="image"> above the stylesheets, so the request leaves as soon as the
    // head arrives instead of when the parser reaches the <picture>. The browser resolves the same srcset
    // and sizes as the <source> below, so it is the file the <img> then displays; the type keeps browsers
    // without AVIF from fetching one.
    preload(url(set, images[set].widths[0], "avif"), { as: "image", type: "image/avif", imageSrcSet: avif, imageSizes: sizes, fetchPriority: "high" });
  }
  return (
    <picture className={s.picture}>
      <source type="image/avif" srcSet={avif} sizes={sizes} />
      <source type="image/webp" srcSet={srcSet(set, "webp")} sizes={sizes} />
      <Image {...rest} alt={alt} sizes={sizes} unoptimized {...(priority ? { loading: "eager", fetchPriority: "high" } : {})} />
    </picture>
  );
}
