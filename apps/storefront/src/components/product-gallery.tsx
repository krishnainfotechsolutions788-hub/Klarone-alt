"use client";
import { useState } from "react";
import Image from "next/image";
import { Badge } from "@/components/ui/badge";

interface ProductGalleryProps {
  title: string;
  thumbnail: string;
  images: string[];
  badges: string[];
  gradeCode?: string;
}

export function ProductGallery({ title, thumbnail, images, badges, gradeCode }: ProductGalleryProps) {
  const gallery = images.length > 0 ? images : thumbnail ? [thumbnail] : [];
  const [selected, setSelected] = useState(0);
  const active = gallery[selected] ?? thumbnail;

  return (
    <div className="space-y-4">
      <div className="relative aspect-[4/3] rounded-2xl bg-sage-100 overflow-hidden">
        {active && (
          <Image
            src={active}
            alt={title}
            fill
            priority
            sizes="(max-width: 1024px) 100vw, 50vw"
            className="object-cover"
          />
        )}
        {badges.length > 0 && (
          <div className="absolute top-3 left-3 flex flex-col gap-1">
            {badges.map((badge) => (
              <Badge key={badge} variant={badge === "bestseller" ? "bestseller" : "lime"}>
                {badge === "bestseller" ? "Best Seller" : badge}
              </Badge>
            ))}
          </div>
        )}
        {gradeCode && (
          <div className="absolute top-3 right-3">
            <Badge variant={`grade${gradeCode}` as "gradeA" | "gradeB" | "gradeC"}>
              Grade {gradeCode}
            </Badge>
          </div>
        )}
      </div>
      {gallery.length > 1 && (
        <div className="flex gap-2 overflow-x-auto pb-2">
          {gallery.map((img, idx) => (
            <button
              key={idx}
              type="button"
              aria-label={`View image ${idx + 1} of ${title}`}
              aria-pressed={idx === selected}
              className={`relative flex-shrink-0 w-20 h-20 rounded-lg overflow-hidden border-2 transition-colors ${
                idx === selected ? "border-lime-400" : "border-transparent hover:border-sage-300"
              }`}
              onClick={() => setSelected(idx)}
            >
              <Image src={img} alt={`${title} view ${idx + 1}`} fill className="object-cover" sizes="80px" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
