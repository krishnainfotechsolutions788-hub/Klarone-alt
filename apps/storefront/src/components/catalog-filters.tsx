"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback } from "react";
import { Accordion, AccordionItem, AccordionTrigger, AccordionContent } from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  BUDGET_BUCKETS,
  CATALOG_COLLECTIONS,
  CATALOG_SORT_OPTIONS,
  USE_CASES,
  type CatalogFacets,
  type CatalogSort,
} from "@klarone/shared";
import { X } from "lucide-react";

const BRANDS = ["Dell", "HP", "Lenovo", "Acer", "ASUS", "Apple"] as const;
const GRADES = ["A", "B", "C"] as const;
const RAM_OPTIONS = [8, 16, 32, 64] as const;
const STORAGE_OPTIONS = [256, 512, 1024, 2048] as const;
const CPU_BRANDS = ["intel", "amd", "apple"] as const;
const GPU_TYPES = ["integrated", "dedicated"] as const;

function facetCount(facets: CatalogFacets, key: keyof CatalogFacets, value: string): number {
  return facets[key].find((facet) => facet.value.toLowerCase() === value.toLowerCase())?.count ?? 0;
}

function useCatalogUrl() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const update = useCallback(
    (changes: Record<string, string | undefined>, options: { resetPage?: boolean } = {}) => {
      const next = new URLSearchParams(searchParams.toString());
      for (const [key, value] of Object.entries(changes)) {
        if (value === undefined || value === "") next.delete(key);
        else next.set(key, value);
      }
      if (options.resetPage !== false) next.delete("page");
      const query = next.toString();
      router.push(query ? `${pathname}?${query}` : pathname, { scroll: false });
    },
    [pathname, router, searchParams]
  );

  const clearAll = useCallback(() => {
    router.push(pathname, { scroll: false });
  }, [pathname, router]);

  return { searchParams, update, clearAll };
}

export function CatalogSortSelect({ value }: { value: CatalogSort }) {
  const { update } = useCatalogUrl();
  return (
    <select
      id="sort"
      value={value}
      onChange={(event) => update({ sort: event.target.value === "featured" ? undefined : event.target.value })}
      className="h-9 rounded-full border border-input bg-background px-3 py-2 text-sm focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50"
    >
      {CATALOG_SORT_OPTIONS.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  );
}

export function CatalogFilterSidebar({
  facets,
  activeFilterCount,
}: {
  facets: CatalogFacets;
  activeFilterCount: number;
}) {
  const { searchParams, update, clearAll } = useCatalogUrl();

  const useCase = searchParams.get("use_case") ?? "";
  const brand = searchParams.get("brand") ?? "";
  const grade = searchParams.get("grade") ?? "";
  const priceMin = searchParams.get("price_min");
  const priceMax = searchParams.get("price_max");
  const gpuType = searchParams.get("gpu_type") ?? "";
  const batteryMin = searchParams.get("battery_min") ?? "";
  const warrantyMin = searchParams.get("warranty_min") ?? "";
  const weightMax = searchParams.get("weight_max") ?? "";
  const screenExact = searchParams.get("screen_min") === searchParams.get("screen_max")
    ? searchParams.get("screen_min") ?? ""
    : "";
  const inStockOnly = searchParams.get("in_stock") === "1";
  const multi = (key: string) =>
    (searchParams.get(key) ?? "")
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);

  const toggleMulti = (key: string, value: string, checked: boolean) => {
    const current = multi(key);
    const next = checked
      ? Array.from(new Set([...current, value]))
      : current.filter((item) => item.toLowerCase() !== value.toLowerCase());
    update({ [key]: next.length ? next.join(",") : undefined });
  };

  const applyPrice = (formData: FormData) => {
    const min = String(formData.get("price_min") ?? "").trim();
    const max = String(formData.get("price_max") ?? "").trim();
    update({ price_min: min || undefined, price_max: max || undefined });
  };

  const bucketActive = (min?: number, max?: number) =>
    (min === undefined ? priceMin === null || priceMin === "" : priceMin === String(min)) &&
    (max === undefined ? priceMax === null || priceMax === "" : priceMax === String(max));

  return (
    <div className="space-y-4">
      <Accordion type="single" defaultValue="use-case" className="border border-border rounded-xl overflow-hidden">
        <AccordionItem value="use-case">
          <AccordionTrigger>Use case</AccordionTrigger>
          <AccordionContent>
            <div className="space-y-2">
              {USE_CASES.map((uc) => {
                const collection = CATALOG_COLLECTIONS.find((c) => c.useCase === uc);
                return (
                  <Label key={uc} className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="radio"
                      name="use_case"
                      value={uc}
                      checked={useCase === uc}
                      onChange={() => update({ use_case: uc })}
                      className="h-4 w-4 rounded-full border-border text-lime-500 focus:ring-lime-500"
                    />
                    <span className="text-sm text-forest-700 capitalize">{uc.replace("-", " ")}</span>
                    <span className="ml-auto text-xs text-forest-500">
                      {facetCount(facets, "use_case", uc)}
                    </span>
                    {collection && <span className="sr-only">{collection.tagline}</span>}
                  </Label>
                );
              })}
              <Label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  name="use_case"
                  value=""
                  checked={!useCase}
                  onChange={() => update({ use_case: undefined })}
                  className="h-4 w-4 rounded-full border-border text-lime-500 focus:ring-lime-500"
                />
                <span className="text-sm text-forest-700">All use cases</span>
              </Label>
            </div>
          </AccordionContent>
        </AccordionItem>
      </Accordion>

      <Accordion type="single" defaultValue="budget" className="border border-border rounded-xl overflow-hidden">
        <AccordionItem value="budget">
          <AccordionTrigger>Budget</AccordionTrigger>
          <AccordionContent>
            <div className="space-y-2">
              {BUDGET_BUCKETS.map((bucket) => (
                <Label key={bucket.handle} className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="radio"
                    name="budget"
                    value={bucket.handle}
                    checked={bucketActive(bucket.min, bucket.max)}
                    onChange={() =>
                      update({
                        price_min: bucket.min ? String(bucket.min) : undefined,
                        price_max: bucket.max ? String(bucket.max) : undefined,
                      })
                    }
                    className="h-4 w-4 rounded-full border-border text-lime-500 focus:ring-lime-500"
                  />
                  <span className="text-sm text-forest-700">{bucket.label}</span>
                </Label>
              ))}
              <form action={applyPrice} className="flex items-end gap-2 pt-2">
                <div className="space-y-1">
                  <Label htmlFor="price_min" className="text-xs text-forest-500">Min ₹</Label>
                  <Input
                    id="price_min"
                    name="price_min"
                    type="number"
                    min="0"
                    defaultValue={priceMin ?? ""}
                    key={`min-${priceMin ?? ""}`}
                    className="w-24"
                  />
                </div>
                <span className="pb-2 text-forest-500">–</span>
                <div className="space-y-1">
                  <Label htmlFor="price_max" className="text-xs text-forest-500">Max ₹</Label>
                  <Input
                    id="price_max"
                    name="price_max"
                    type="number"
                    min="0"
                    defaultValue={priceMax ?? ""}
                    key={`max-${priceMax ?? ""}`}
                    className="w-24"
                  />
                </div>
                <Button type="submit" size="sm" variant="outline">Apply</Button>
              </form>
            </div>
          </AccordionContent>
        </AccordionItem>
      </Accordion>

      <Accordion type="single" defaultValue="brand" className="border border-border rounded-xl overflow-hidden">
        <AccordionItem value="brand">
          <AccordionTrigger>Brand</AccordionTrigger>
          <AccordionContent>
            <div className="space-y-2">
              {BRANDS.map((item) => (
                <Label key={item} className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="radio"
                    name="brand"
                    value={item}
                    checked={brand === item}
                    onChange={() => update({ brand: item })}
                    className="h-4 w-4 rounded-full border-border text-lime-500 focus:ring-lime-500"
                  />
                  <span className="text-sm text-forest-700">{item}</span>
                  <span className="ml-auto text-xs text-forest-500">
                    ({facetCount(facets, "brand", item)})
                  </span>
                </Label>
              ))}
              <Label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  name="brand"
                  value=""
                  checked={!brand}
                  onChange={() => update({ brand: undefined })}
                  className="h-4 w-4 rounded-full border-border text-lime-500 focus:ring-lime-500"
                />
                <span className="text-sm text-forest-700">All brands</span>
              </Label>
            </div>
          </AccordionContent>
        </AccordionItem>
      </Accordion>

      <Accordion type="single" defaultValue="grade" className="border border-border rounded-xl overflow-hidden">
        <AccordionItem value="grade">
          <AccordionTrigger>Condition Grade</AccordionTrigger>
          <AccordionContent>
            <div className="space-y-2">
              {GRADES.map((item) => (
                <Label key={item} className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="radio"
                    name="grade"
                    value={item}
                    checked={grade === item}
                    onChange={() => update({ grade: item })}
                    className="h-4 w-4 rounded-full border-border text-lime-500 focus:ring-lime-500"
                  />
                  <span className="text-sm text-forest-700">Grade {item}</span>
                  <span className="ml-auto text-xs text-forest-500">
                    ({facetCount(facets, "grade", item)})
                  </span>
                </Label>
              ))}
              <Label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  name="grade"
                  value=""
                  checked={!grade}
                  onChange={() => update({ grade: undefined })}
                  className="h-4 w-4 rounded-full border-border text-lime-500 focus:ring-lime-500"
                />
                <span className="text-sm text-forest-700">All grades</span>
              </Label>
            </div>
          </AccordionContent>
        </AccordionItem>
      </Accordion>

      <Accordion type="multiple" defaultValue={[]} className="border border-border rounded-xl overflow-hidden">
        <AccordionItem value="ram">
          <AccordionTrigger>RAM</AccordionTrigger>
          <AccordionContent>
            <div className="space-y-2">
              {RAM_OPTIONS.map((ram) => (
                <Label key={ram} className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={multi("ram_gb").includes(String(ram))}
                    onChange={(e) => toggleMulti("ram_gb", String(ram), e.target.checked)}
                    className="h-4 w-4 rounded border-border text-lime-500 focus:ring-lime-500"
                  />
                  <span className="text-sm text-forest-700">{ram} GB</span>
                  <span className="ml-auto text-xs text-forest-500">
                    ({facetCount(facets, "ram_gb", String(ram))})
                  </span>
                </Label>
              ))}
            </div>
          </AccordionContent>
        </AccordionItem>

        <AccordionItem value="storage">
          <AccordionTrigger>Storage</AccordionTrigger>
          <AccordionContent>
            <div className="space-y-2">
              {STORAGE_OPTIONS.map((storage) => (
                <Label key={storage} className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={multi("storage_gb").includes(String(storage))}
                    onChange={(e) => toggleMulti("storage_gb", String(storage), e.target.checked)}
                    className="h-4 w-4 rounded border-border text-lime-500 focus:ring-lime-500"
                  />
                  <span className="text-sm text-forest-700">
                    {storage >= 1024 ? `${storage / 1024} TB` : `${storage} GB`}
                  </span>
                  <span className="ml-auto text-xs text-forest-500">
                    ({facetCount(facets, "storage_gb", String(storage))})
                  </span>
                </Label>
              ))}
            </div>
          </AccordionContent>
        </AccordionItem>

        <AccordionItem value="cpu">
          <AccordionTrigger>Processor Brand</AccordionTrigger>
          <AccordionContent>
            <div className="space-y-2">
              {CPU_BRANDS.map((cpu) => (
                <Label key={cpu} className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={multi("cpu_brand").map((v) => v.toLowerCase()).includes(cpu)}
                    onChange={(e) => toggleMulti("cpu_brand", cpu, e.target.checked)}
                    className="h-4 w-4 rounded border-border text-lime-500 focus:ring-lime-500"
                  />
                  <span className="text-sm text-forest-700 capitalize">{cpu}</span>
                  <span className="ml-auto text-xs text-forest-500">
                    ({facetCount(facets, "cpu_brand", cpu)})
                  </span>
                </Label>
              ))}
            </div>
          </AccordionContent>
        </AccordionItem>

        <AccordionItem value="gpu">
          <AccordionTrigger>Graphics</AccordionTrigger>
          <AccordionContent>
            <div className="space-y-2">
              {GPU_TYPES.map((gpu) => (
                <Label key={gpu} className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={gpuType === gpu}
                    onChange={(e) => update({ gpu_type: e.target.checked ? gpu : undefined })}
                    className="h-4 w-4 rounded border-border text-lime-500 focus:ring-lime-500"
                  />
                  <span className="text-sm text-forest-700 capitalize">{gpu}</span>
                </Label>
              ))}
            </div>
          </AccordionContent>
        </AccordionItem>

        <AccordionItem value="battery">
          <AccordionTrigger>Minimum Battery Health</AccordionTrigger>
          <AccordionContent>
            <div className="space-y-2">
              {[70, 80, 88, 90].map((pct) => (
                <Label key={pct} className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="radio"
                    name="battery"
                    value={String(pct)}
                    checked={batteryMin === String(pct)}
                    onChange={() => update({ battery_min: String(pct) })}
                    className="h-4 w-4 rounded-full border-border text-lime-500 focus:ring-lime-500"
                  />
                  <span className="text-sm text-forest-700">{pct}%+</span>
                </Label>
              ))}
              <Label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  name="battery"
                  value=""
                  checked={!batteryMin}
                  onChange={() => update({ battery_min: undefined })}
                  className="h-4 w-4 rounded-full border-border text-lime-500 focus:ring-lime-500"
                />
                <span className="text-sm text-forest-700">Any</span>
              </Label>
            </div>
          </AccordionContent>
        </AccordionItem>

        <AccordionItem value="warranty">
          <AccordionTrigger>Minimum Warranty</AccordionTrigger>
          <AccordionContent>
            <div className="space-y-2">
              {[3, 6, 12].map((months) => (
                <Label key={months} className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="radio"
                    name="warranty"
                    value={String(months)}
                    checked={warrantyMin === String(months)}
                    onChange={() => update({ warranty_min: String(months) })}
                    className="h-4 w-4 rounded-full border-border text-lime-500 focus:ring-lime-500"
                  />
                  <span className="text-sm text-forest-700">
                    {months} month{months > 1 ? "s" : ""}+
                  </span>
                </Label>
              ))}
              <Label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  name="warranty"
                  value=""
                  checked={!warrantyMin}
                  onChange={() => update({ warranty_min: undefined })}
                  className="h-4 w-4 rounded-full border-border text-lime-500 focus:ring-lime-500"
                />
                <span className="text-sm text-forest-700">Any</span>
              </Label>
            </div>
          </AccordionContent>
        </AccordionItem>

        <AccordionItem value="screen">
          <AccordionTrigger>Screen Size</AccordionTrigger>
          <AccordionContent>
            <div className="space-y-2">
              {[13, 14, 15, 16, 17].map((inch) => (
                <Label key={inch} className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={screenExact === String(inch)}
                    onChange={(e) =>
                      update(
                        e.target.checked
                          ? { screen_min: String(inch), screen_max: String(inch) }
                          : { screen_min: undefined, screen_max: undefined }
                      )
                    }
                    className="h-4 w-4 rounded border-border text-lime-500 focus:ring-lime-500"
                  />
                  <span className="text-sm text-forest-700">{inch}″</span>
                </Label>
              ))}
            </div>
          </AccordionContent>
        </AccordionItem>

        <AccordionItem value="weight">
          <AccordionTrigger>Maximum Weight</AccordionTrigger>
          <AccordionContent>
            <div className="space-y-2">
              {[1.2, 1.4, 1.6, 1.8, 2.0, 2.5].map((kg) => (
                <Label key={kg} className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="radio"
                    name="weight"
                    value={String(kg)}
                    checked={weightMax === String(kg)}
                    onChange={() => update({ weight_max: String(kg) })}
                    className="h-4 w-4 rounded-full border-border text-lime-500 focus:ring-lime-500"
                  />
                  <span className="text-sm text-forest-700">≤ {kg} kg</span>
                </Label>
              ))}
              <Label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  name="weight"
                  value=""
                  checked={!weightMax}
                  onChange={() => update({ weight_max: undefined })}
                  className="h-4 w-4 rounded-full border-border text-lime-500 focus:ring-lime-500"
                />
                <span className="text-sm text-forest-700">Any</span>
              </Label>
            </div>
          </AccordionContent>
        </AccordionItem>

        <AccordionItem value="stock">
          <AccordionTrigger>Availability</AccordionTrigger>
          <AccordionContent>
            <div className="space-y-2">
              <Label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={inStockOnly}
                  onChange={(e) => update({ in_stock: e.target.checked ? "1" : undefined })}
                  className="h-4 w-4 rounded border-border text-lime-500 focus:ring-lime-500"
                />
                <span className="text-sm text-forest-700">In stock only</span>
              </Label>
            </div>
          </AccordionContent>
        </AccordionItem>
      </Accordion>

      {activeFilterCount > 0 && (
        <Button
          variant="ghost"
          size="sm"
          className="w-full justify-start text-forest-600 hover:text-forest-950"
          onClick={clearAll}
        >
          <X className="h-4 w-4 mr-1" />
          Clear all filters
        </Button>
      )}
    </div>
  );
}
