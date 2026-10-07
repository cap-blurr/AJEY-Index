import Image, { type ImageProps } from "next/image";
import { preload } from "react-dom";
import { images, type ImageName } from "@/lib/landing/images.gen";
import s from "./picture.module.css";

type Props = Omit<ImageProps, "src" | "srcSet" | "loader" | "unoptimized" | "sizes" | "priority" | "loading" | "fetchPriority"> & {
  /** The pre-rendered set in public/landing/v (scripts/build-images.mjs); its master in public/landing is the fallback for browsers without AVIF or WebP. */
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
 * so no visitor waits for a cold transformation. The <img> keeps next/image's lazy loading; the browser
 * picks the format and width from the <source>s. placeholder="blur" shows the set's pre-blurred 16px
 * WebP (scripts/build-images.mjs) rather than next/image's SVG-filtered one, which was costly to paint.
 * Everything comes from the generated manifest, so no static image import (and its base64 preview) rides in the bundle.
 */
export function Picture({ set, sizes, alt, priority, placeholder, ...rest }: Props) {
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
      <Image
        {...rest}
        src={`/landing/${images[set].file}`}
        alt={alt}
        sizes={sizes}
        unoptimized
        placeholder={placeholder === "blur" ? images[set].placeholder : placeholder}
        {...(priority ? { loading: "eager", fetchPriority: "high" } : {})}
      />
    </picture>
  );
}
