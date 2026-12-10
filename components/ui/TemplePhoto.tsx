"use client";
import { useState } from "react";

export default function TemplePhoto({
  photo = "",
  className = "",
}: {
  photo?: string;
  className?: string;
}) {
  const [failed, setFailed] = useState("");
  const custom = Boolean(photo && failed !== photo);
  const src = custom
    ? photo
    : `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/assets/deoghar-satsang-mandir.jpg`;
  return (
    <figure className={`temple-photo ${className}`}>
      <img
        src={src}
        alt={
          custom
            ? "Our Sri Mandir"
            : "Devotees gathered at Satsang Ashram, Deoghar"
        }
        width={960}
        height={636}
        onError={() => setFailed(src)}
      />
      <figcaption>
        {custom ? (
          "Our Sri Mandir"
        ) : (
          <>
            Satsang Ashram, Deoghar{" "}
            <span>
              Photo:{" "}
              <a
                href="https://commons.wikimedia.org/wiki/File:Deoghar_Satsang_Ashram.jpg"
                target="_blank"
                rel="noreferrer"
              >
                MatirManush
              </a>{" "}
              ·{" "}
              <a
                href="https://creativecommons.org/licenses/by-sa/4.0/"
                target="_blank"
                rel="noreferrer"
              >
                CC BY-SA 4.0
              </a>
            </span>
          </>
        )}
      </figcaption>
    </figure>
  );
}
