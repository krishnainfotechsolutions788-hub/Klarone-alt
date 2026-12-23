"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Scale } from "lucide-react";
import type { CatalogProduct } from "@klarone/shared";

const MAX_COMPARE = 3;
const STORAGE_KEY = "klarone_compare";

interface CompareButtonProps {
  product: CatalogProduct;
}

export function CompareButton({ product }: CompareButtonProps) {
  const [inCompare, setInCompare] = useState(false);
  const [full, setFull] = useState(false);

  useEffect(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      const list = stored ? JSON.parse(stored) : [];
      if (Array.isArray(list)) {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setInCompare(list.some((item) => item?.handle === product.handle));
        setFull(list.length >= MAX_COMPARE);
      }
    } catch {}
  }, [product.handle]);

  const add = () => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      const list = stored ? JSON.parse(stored) : [];
      const current: CatalogProduct[] = Array.isArray(list) ? list : [];
      if (current.some((item) => item?.handle === product.handle)) {
        setInCompare(true);
        return;
      }
      if (current.length >= MAX_COMPARE) {
        setFull(true);
        return;
      }
      localStorage.setItem(STORAGE_KEY, JSON.stringify([...current, product]));
      setInCompare(true);
    } catch {}
  };

  if (inCompare) {
    return (
      <Link href="/compare" className="text-sm text-forest-700 hover:underline flex items-center gap-1">
        <Scale className="h-4 w-4" />
        Added to compare — view
      </Link>
    );
  }

  if (full) {
    return (
      <Link href="/compare" className="text-sm text-forest-600 hover:underline flex items-center gap-1">
        <Scale className="h-4 w-4" />
        Compare list full (3) — view
      </Link>
    );
  }

  return (
    <button
      type="button"
      onClick={add}
      className="text-sm text-forest-700 hover:underline flex items-center gap-1"
    >
      <Scale className="h-4 w-4" />
      Add to compare
    </button>
  );
}
