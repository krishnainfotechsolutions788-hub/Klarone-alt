import type {
  CatalogGrade,
  CatalogSpecs,
  TestingChecklistItem,
  UseCase,
} from "@klarone/shared";
import { DEFAULT_GRADES } from "@klarone/shared";

export const STANDARD_TESTING_CHECKLIST: TestingChecklistItem[] = [
  { item: "Power-on & boot", status: "Pass" },
  { item: "Display & dead pixels", status: "Pass" },
  { item: "Keyboard & trackpad", status: "Pass" },
  { item: "Ports & charging", status: "Pass" },
  { item: "Wi-Fi & Bluetooth", status: "Pass" },
  { item: "Speakers & webcam", status: "Pass" },
  { item: "Battery health check", status: "Pass" },
  { item: "Thermal & stress test", status: "Pass" },
];

export const DEFAULT_ACCESSORIES = ["Charger", "Power cable"];

export interface SeedVariantInput {
  sku: string;
  grade: string;
  battery_health_pct: number;
  warranty_months?: number;
  price_inr: number;
  mrp_inr: number;
  stock_qty: number;
  cosmetic_notes?: string;
}

export interface SeedProductInput {
  handle: string;
  title: string;
  brand: string;
  model: string;
  subtitle: string;
  highlight: string;
  specs: CatalogSpecs;
  ports: string[];
  use_case_tags: UseCase[];
  badges: string[];
  accessories_included?: string[];
  testing_checklist?: TestingChecklistItem[];
  variants: SeedVariantInput[];
}

/**
 * 28 realistic refurbished laptop models (30 sellable variants across grades).
 * Specs and prices are local seed fixtures for browsing/UI verification; stock
 * figures are fixture data until the stock source decision (OD-003) is made.
 */
export const SEED_GRADES: CatalogGrade[] = DEFAULT_GRADES;

export const SEED_PRODUCTS: SeedProductInput[] = [
  {
    handle: "dell-latitude-5420-i5-16gb",
    title: "Dell Latitude 5420",
    brand: "Dell",
    model: "Latitude 5420",
    subtitle: "Intel Core i5-1145G7 · 16 GB RAM · 512 GB SSD",
    highlight:
      "A dependable 14-inch office workhorse with all-day battery and a comfortable keyboard.",
    specs: {
      cpu_brand: "intel",
      cpu_family: "i5",
      cpu_model: "i5-1145G7",
      ram_gb: 16,
      ram_type: "DDR4",
      storage_gb: 512,
      storage_type: "SSD",
      gpu_type: "integrated",
      gpu_model: "Intel Iris Xe",
      vram_gb: null,
      screen_size_in: 14.0,
      resolution: "1920x1080",
      refresh_rate_hz: 60,
      weight_kg: 1.5,
      os: "Windows 11 Pro",
    },
    ports: ["USB-C (Thunderbolt 4)", "2x USB-A", "HDMI 2.0", "RJ-45 LAN", "microSD", "3.5 mm audio"],
    use_case_tags: ["business", "student"],
    badges: ["bestseller"],
    variants: [
      { sku: "KL-DELL-5420-A", grade: "A", battery_health_pct: 92, price_inr: 34999, mrp_inr: 72990, stock_qty: 4 },
      { sku: "KL-DELL-5420-B", grade: "B", battery_health_pct: 84, price_inr: 31999, mrp_inr: 72990, stock_qty: 2 },
    ],
  },
  {
    handle: "lenovo-thinkpad-t14-gen-2",
    title: "Lenovo ThinkPad T14 Gen 2",
    brand: "Lenovo",
    model: "ThinkPad T14 Gen 2",
    subtitle: "Intel Core i5-1135G7 · 16 GB RAM · 512 GB SSD",
    highlight:
      "The classic no-nonsense business laptop — tough, light and easy to type on for long hours.",
    specs: {
      cpu_brand: "intel",
      cpu_family: "i5",
      cpu_model: "i5-1135G7",
      ram_gb: 16,
      ram_type: "DDR4",
      storage_gb: 512,
      storage_type: "SSD",
      gpu_type: "integrated",
      gpu_model: "Intel Iris Xe",
      vram_gb: null,
      screen_size_in: 14.0,
      resolution: "1920x1080",
      refresh_rate_hz: 60,
      weight_kg: 1.46,
      os: "Windows 11 Pro",
    },
    ports: ["USB-C", "2x USB-A", "HDMI 2.0", "microSD", "3.5 mm audio"],
    use_case_tags: ["business", "student", "lightweight"],
    badges: ["bestseller"],
    variants: [
      { sku: "KL-LEN-T14G2-A", grade: "A", battery_health_pct: 90, price_inr: 36999, mrp_inr: 78990, stock_qty: 3 },
    ],
  },
  {
    handle: "hp-elitebook-840-g8",
    title: "HP EliteBook 840 G8",
    brand: "HP",
    model: "EliteBook 840 G8",
    subtitle: "Intel Core i5-1135G7 · 16 GB RAM · 512 GB SSD",
    highlight:
      "A slim 1.32 kg business ultrabook with a bright screen and an excellent keyboard for travel.",
    specs: {
      cpu_brand: "intel",
      cpu_family: "i5",
      cpu_model: "i5-1135G7",
      ram_gb: 16,
      ram_type: "DDR4",
      storage_gb: 512,
      storage_type: "SSD",
      gpu_type: "integrated",
      gpu_model: "Intel Iris Xe",
      vram_gb: null,
      screen_size_in: 14.0,
      resolution: "1920x1080",
      refresh_rate_hz: 60,
      weight_kg: 1.32,
      os: "Windows 11 Pro",
    },
    ports: ["2x USB-C (Thunderbolt 4)", "2x USB-A", "HDMI 2.0", "3.5 mm audio"],
    use_case_tags: ["business", "lightweight"],
    badges: [],
    variants: [
      { sku: "KL-HP-840G8-B", grade: "B", battery_health_pct: 86, warranty_months: 6, price_inr: 33999, mrp_inr: 74990, stock_qty: 5 },
    ],
  },
  {
    handle: "dell-inspiron-15-3511",
    title: "Dell Inspiron 15 3511",
    brand: "Dell",
    model: "Inspiron 15 3511",
    subtitle: "Intel Core i3-1115G4 · 8 GB RAM · 256 GB SSD",
    highlight:
      "A simple 15-inch laptop for classes, assignments, video calls and everyday browsing.",
    specs: {
      cpu_brand: "intel",
      cpu_family: "i3",
      cpu_model: "i3-1115G4",
      ram_gb: 8,
      ram_type: "DDR4",
      storage_gb: 256,
      storage_type: "SSD",
      gpu_type: "integrated",
      gpu_model: "Intel UHD",
      vram_gb: null,
      screen_size_in: 15.6,
      resolution: "1920x1080",
      refresh_rate_hz: 60,
      weight_kg: 1.8,
      os: "Windows 11 Home",
    },
    ports: ["USB-C", "2x USB-A", "HDMI 1.4", "SD card reader", "3.5 mm audio"],
    use_case_tags: ["student", "business"],
    badges: ["bestseller", "value"],
    variants: [
      { sku: "KL-DELL-3511-B", grade: "B", battery_health_pct: 84, price_inr: 22999, mrp_inr: 46990, stock_qty: 8 },
    ],
  },
  {
    handle: "hp-15s-eq2144au-ryzen-5",
    title: "HP 15s (Ryzen 5)",
    brand: "HP",
    model: "15s-eq2144AU",
    subtitle: "AMD Ryzen 5 5500U · 8 GB RAM · 512 GB SSD",
    highlight:
      "A fast everyday laptop for college and home office work, with plenty of storage for files and shows.",
    specs: {
      cpu_brand: "amd",
      cpu_family: "Ryzen 5",
      cpu_model: "Ryzen 5 5500U",
      ram_gb: 8,
      ram_type: "DDR4",
      storage_gb: 512,
      storage_type: "SSD",
      gpu_type: "integrated",
      gpu_model: "AMD Radeon Graphics",
      vram_gb: null,
      screen_size_in: 15.6,
      resolution: "1920x1080",
      refresh_rate_hz: 60,
      weight_kg: 1.69,
      os: "Windows 11 Home",
    },
    ports: ["USB-C", "2x USB-A", "HDMI 1.4", "SD card reader", "3.5 mm audio"],
    use_case_tags: ["student", "business"],
    badges: ["value"],
    variants: [
      { sku: "KL-HP-15S-A", grade: "A", battery_health_pct: 91, price_inr: 27999, mrp_inr: 54990, stock_qty: 6 },
    ],
  },
  {
    handle: "lenovo-ideapad-slim-3-ryzen-5",
    title: "Lenovo IdeaPad Slim 3",
    brand: "Lenovo",
    model: "IdeaPad Slim 3 15ABA7",
    subtitle: "AMD Ryzen 5 5500U · 8 GB RAM · 512 GB SSD",
    highlight:
      "A slim 15-inch laptop for assignments, streaming and browsing, light enough for a backpack.",
    specs: {
      cpu_brand: "amd",
      cpu_family: "Ryzen 5",
      cpu_model: "Ryzen 5 5500U",
      ram_gb: 8,
      ram_type: "DDR4",
      storage_gb: 512,
      storage_type: "SSD",
      gpu_type: "integrated",
      gpu_model: "AMD Radeon Graphics",
      vram_gb: null,
      screen_size_in: 15.6,
      resolution: "1920x1080",
      refresh_rate_hz: 60,
      weight_kg: 1.62,
      os: "Windows 11 Home",
    },
    ports: ["USB-C", "2x USB-A", "HDMI 1.4", "SD card reader", "3.5 mm audio"],
    use_case_tags: ["student", "lightweight"],
    badges: [],
    variants: [
      { sku: "KL-LEN-IDEAPAD3-B", grade: "B", battery_health_pct: 85, price_inr: 25999, mrp_inr: 51990, stock_qty: 7 },
    ],
  },
  {
    handle: "acer-aspire-3-a315",
    title: "Acer Aspire 3 A315",
    brand: "Acer",
    model: "Aspire 3 A315-24P",
    subtitle: "AMD Ryzen 3 7320U · 8 GB RAM · 256 GB SSD",
    highlight:
      "A budget-friendly laptop for documents, online classes and web browsing.",
    specs: {
      cpu_brand: "amd",
      cpu_family: "Ryzen 3",
      cpu_model: "Ryzen 3 7320U",
      ram_gb: 8,
      ram_type: "LPDDR5",
      storage_gb: 256,
      storage_type: "SSD",
      gpu_type: "integrated",
      gpu_model: "AMD Radeon 610M",
      vram_gb: null,
      screen_size_in: 15.6,
      resolution: "1920x1080",
      refresh_rate_hz: 60,
      weight_kg: 1.78,
      os: "Windows 11 Home",
    },
    ports: ["USB-C", "2x USB-A", "HDMI 1.4", "3.5 mm audio"],
    use_case_tags: ["student"],
    badges: ["value"],
    variants: [
      { sku: "KL-ACER-A315-C", grade: "C", battery_health_pct: 78, warranty_months: 3, price_inr: 19999, mrp_inr: 39990, stock_qty: 9 },
    ],
  },
  {
    handle: "dell-latitude-3420",
    title: "Dell Latitude 3420",
    brand: "Dell",
    model: "Latitude 3420",
    subtitle: "Intel Core i5-1135G7 · 8 GB RAM · 256 GB SSD",
    highlight:
      "A sturdy 14-inch business laptop for everyday office apps and college work.",
    specs: {
      cpu_brand: "intel",
      cpu_family: "i5",
      cpu_model: "i5-1135G7",
      ram_gb: 8,
      ram_type: "DDR4",
      storage_gb: 256,
      storage_type: "SSD",
      gpu_type: "integrated",
      gpu_model: "Intel Iris Xe",
      vram_gb: null,
      screen_size_in: 14.0,
      resolution: "1366x768",
      refresh_rate_hz: 60,
      weight_kg: 1.52,
      os: "Windows 11 Pro",
    },
    ports: ["USB-C", "2x USB-A", "HDMI 1.4", "RJ-45 LAN", "3.5 mm audio"],
    use_case_tags: ["student", "business"],
    badges: ["value"],
    variants: [
      { sku: "KL-DELL-3420-C", grade: "C", battery_health_pct: 76, warranty_months: 3, price_inr: 24999, mrp_inr: 52990, stock_qty: 3 },
    ],
  },
  {
    handle: "hp-probook-450-g8",
    title: "HP ProBook 450 G8",
    brand: "HP",
    model: "ProBook 450 G8",
    subtitle: "Intel Core i5-1135G7 · 16 GB RAM · 512 GB SSD",
    highlight:
      "A roomy 15.6-inch work laptop with enough memory for spreadsheets, calls and many browser tabs.",
    specs: {
      cpu_brand: "intel",
      cpu_family: "i5",
      cpu_model: "i5-1135G7",
      ram_gb: 16,
      ram_type: "DDR4",
      storage_gb: 512,
      storage_type: "SSD",
      gpu_type: "integrated",
      gpu_model: "Intel Iris Xe",
      vram_gb: null,
      screen_size_in: 15.6,
      resolution: "1920x1080",
      refresh_rate_hz: 60,
      weight_kg: 1.74,
      os: "Windows 11 Pro",
    },
    ports: ["USB-C", "2x USB-A", "HDMI 1.4", "RJ-45 LAN", "3.5 mm audio"],
    use_case_tags: ["business", "student"],
    badges: [],
    variants: [
      { sku: "KL-HP-450G8-A", grade: "A", battery_health_pct: 89, price_inr: 31999, mrp_inr: 68990, stock_qty: 4 },
    ],
  },
  {
    handle: "lenovo-thinkpad-e14-gen-3",
    title: "Lenovo ThinkPad E14 Gen 3",
    brand: "Lenovo",
    model: "ThinkPad E14 Gen 3",
    subtitle: "AMD Ryzen 5 5500U · 16 GB RAM · 512 GB SSD",
    highlight:
      "A quick 14-inch ThinkPad with plenty of memory for work, study and light creative apps.",
    specs: {
      cpu_brand: "amd",
      cpu_family: "Ryzen 5",
      cpu_model: "Ryzen 5 5500U",
      ram_gb: 16,
      ram_type: "DDR4",
      storage_gb: 512,
      storage_type: "SSD",
      gpu_type: "integrated",
      gpu_model: "AMD Radeon Graphics",
      vram_gb: null,
      screen_size_in: 14.0,
      resolution: "1920x1080",
      refresh_rate_hz: 60,
      weight_kg: 1.59,
      os: "Windows 11 Pro",
    },
    ports: ["USB-C", "USB-A", "HDMI 1.4", "RJ-45 LAN", "3.5 mm audio"],
    use_case_tags: ["business", "student"],
    badges: ["value"],
    variants: [
      { sku: "KL-LEN-E14G3-B", grade: "B", battery_health_pct: 83, price_inr: 29999, mrp_inr: 62990, stock_qty: 5 },
    ],
  },
  {
    handle: "asus-vivobook-15-x1502",
    title: "ASUS Vivobook 15 X1502",
    brand: "ASUS",
    model: "Vivobook 15 X1502ZA",
    subtitle: "Intel Core i5-1240P · 16 GB RAM · 512 GB SSD",
    highlight:
      "A newer-generation 15-inch laptop with strong everyday speed for college and office work.",
    specs: {
      cpu_brand: "intel",
      cpu_family: "i5",
      cpu_model: "i5-1240P",
      ram_gb: 16,
      ram_type: "DDR4",
      storage_gb: 512,
      storage_type: "SSD",
      gpu_type: "integrated",
      gpu_model: "Intel Iris Xe",
      vram_gb: null,
      screen_size_in: 15.6,
      resolution: "1920x1080",
      refresh_rate_hz: 60,
      weight_kg: 1.7,
      os: "Windows 11 Home",
    },
    ports: ["USB-C", "2x USB-A", "HDMI 1.4", "3.5 mm audio"],
    use_case_tags: ["student", "business"],
    badges: ["new"],
    variants: [
      { sku: "KL-ASUS-X1502-A", grade: "A", battery_health_pct: 93, price_inr: 37999, mrp_inr: 72990, stock_qty: 4 },
    ],
  },
  {
    handle: "dell-xps-13-9310",
    title: "Dell XPS 13 9310",
    brand: "Dell",
    model: "XPS 13 9310",
    subtitle: "Intel Core i7-1165G7 · 16 GB RAM · 512 GB SSD",
    highlight:
      "A premium 1.2 kg ultrabook with a gorgeous 13.4-inch screen for travel, writing and design.",
    specs: {
      cpu_brand: "intel",
      cpu_family: "i7",
      cpu_model: "i7-1165G7",
      ram_gb: 16,
      ram_type: "LPDDR4x",
      storage_gb: 512,
      storage_type: "SSD",
      gpu_type: "integrated",
      gpu_model: "Intel Iris Xe",
      vram_gb: null,
      screen_size_in: 13.4,
      resolution: "1920x1200",
      refresh_rate_hz: 60,
      weight_kg: 1.2,
      os: "Windows 11 Pro",
    },
    ports: ["2x USB-C (Thunderbolt 4)", "3.5 mm audio", "microSD"],
    use_case_tags: ["creator", "business", "lightweight"],
    badges: ["premium"],
    variants: [
      { sku: "KL-DELL-XPS13-A", grade: "A", battery_health_pct: 88, price_inr: 54999, mrp_inr: 119990, stock_qty: 2 },
    ],
  },
  {
    handle: "lenovo-yoga-slim-7-ryzen-7",
    title: "Lenovo Yoga Slim 7",
    brand: "Lenovo",
    model: "Yoga Slim 7 14ARE05",
    subtitle: "AMD Ryzen 7 5800U · 16 GB RAM · 512 GB SSD",
    highlight:
      "A light, powerful 14-inch laptop for photo editing, coding and serious multitasking.",
    specs: {
      cpu_brand: "amd",
      cpu_family: "Ryzen 7",
      cpu_model: "Ryzen 7 5800U",
      ram_gb: 16,
      ram_type: "LPDDR4x",
      storage_gb: 512,
      storage_type: "SSD",
      gpu_type: "integrated",
      gpu_model: "AMD Radeon Graphics",
      vram_gb: null,
      screen_size_in: 14.0,
      resolution: "1920x1080",
      refresh_rate_hz: 60,
      weight_kg: 1.32,
      os: "Windows 11 Home",
    },
    ports: ["2x USB-C", "USB-A", "HDMI 1.4", "3.5 mm audio"],
    use_case_tags: ["creator", "lightweight", "business"],
    badges: [],
    variants: [
      { sku: "KL-LEN-YOGA7-A", grade: "A", battery_health_pct: 90, price_inr: 48999, mrp_inr: 99990, stock_qty: 3 },
    ],
  },
  {
    handle: "hp-envy-13-ba",
    title: "HP Envy 13",
    brand: "HP",
    model: "Envy 13-ba1001TX",
    subtitle: "Intel Core i5-1135G7 · 8 GB RAM · 256 GB SSD",
    highlight:
      "A compact 13.3-inch laptop that is easy to carry and quick for everyday work.",
    specs: {
      cpu_brand: "intel",
      cpu_family: "i5",
      cpu_model: "i5-1135G7",
      ram_gb: 8,
      ram_type: "DDR4",
      storage_gb: 256,
      storage_type: "SSD",
      gpu_type: "integrated",
      gpu_model: "Intel Iris Xe",
      vram_gb: null,
      screen_size_in: 13.3,
      resolution: "1920x1080",
      refresh_rate_hz: 60,
      weight_kg: 1.3,
      os: "Windows 11 Home",
    },
    ports: ["2x USB-C", "USB-A", "microSD", "3.5 mm audio"],
    use_case_tags: ["student", "lightweight"],
    badges: [],
    variants: [
      { sku: "KL-HP-ENVY13-B", grade: "B", battery_health_pct: 82, price_inr: 32999, mrp_inr: 69990, stock_qty: 2 },
    ],
  },
  {
    handle: "asus-rog-strix-g15-rtx-3050",
    title: "ASUS ROG Strix G15",
    brand: "ASUS",
    model: "ROG Strix G15 G513",
    subtitle: "AMD Ryzen 7 4800H · 16 GB RAM · 512 GB SSD · RTX 3050",
    highlight:
      "A proper gaming laptop with a 144 Hz screen and RTX graphics for smooth competitive play.",
    specs: {
      cpu_brand: "amd",
      cpu_family: "Ryzen 7",
      cpu_model: "Ryzen 7 4800H",
      ram_gb: 16,
      ram_type: "DDR4",
      storage_gb: 512,
      storage_type: "SSD",
      gpu_type: "dedicated",
      gpu_model: "NVIDIA GeForce RTX 3050",
      vram_gb: 4,
      screen_size_in: 15.6,
      resolution: "1920x1080",
      refresh_rate_hz: 144,
      weight_kg: 2.3,
      os: "Windows 11 Home",
    },
    ports: ["USB-C", "3x USB-A", "HDMI 2.0", "RJ-45 LAN", "3.5 mm audio"],
    use_case_tags: ["gaming", "creator"],
    badges: ["bestseller"],
    variants: [
      { sku: "KL-ASUS-G15-A", grade: "A", battery_health_pct: 87, price_inr: 64999, mrp_inr: 129990, stock_qty: 2 },
      { sku: "KL-ASUS-G15-B", grade: "B", battery_health_pct: 82, price_inr: 59999, mrp_inr: 129990, stock_qty: 1 },
    ],
  },
  {
    handle: "lenovo-legion-5-rtx-3050",
    title: "Lenovo Legion 5",
    brand: "Lenovo",
    model: "Legion 5 15ACH6H",
    subtitle: "AMD Ryzen 5 5600H · 16 GB RAM · 512 GB SSD · RTX 3050",
    highlight:
      "A well-cooled gaming laptop that also handles video editing and heavy college workloads.",
    specs: {
      cpu_brand: "amd",
      cpu_family: "Ryzen 5",
      cpu_model: "Ryzen 5 5600H",
      ram_gb: 16,
      ram_type: "DDR4",
      storage_gb: 512,
      storage_type: "SSD",
      gpu_type: "dedicated",
      gpu_model: "NVIDIA GeForce RTX 3050",
      vram_gb: 4,
      screen_size_in: 15.6,
      resolution: "1920x1080",
      refresh_rate_hz: 120,
      weight_kg: 2.4,
      os: "Windows 11 Home",
    },
    ports: ["USB-C", "3x USB-A", "HDMI 2.1", "RJ-45 LAN", "3.5 mm audio"],
    use_case_tags: ["gaming", "creator"],
    badges: [],
    variants: [
      { sku: "KL-LEN-LEGION5-B", grade: "B", battery_health_pct: 81, price_inr: 54999, mrp_inr: 109990, stock_qty: 3 },
    ],
  },
  {
    handle: "hp-victus-15-rtx-3050",
    title: "HP Victus 15",
    brand: "HP",
    model: "Victus 15-fa0xxx",
    subtitle: "Intel Core i5-12450H · 16 GB RAM · 512 GB SSD · RTX 3050",
    highlight:
      "A newer gaming laptop with a 144 Hz display and RTX graphics at a sensible price.",
    specs: {
      cpu_brand: "intel",
      cpu_family: "i5",
      cpu_model: "i5-12450H",
      ram_gb: 16,
      ram_type: "DDR4",
      storage_gb: 512,
      storage_type: "SSD",
      gpu_type: "dedicated",
      gpu_model: "NVIDIA GeForce RTX 3050",
      vram_gb: 4,
      screen_size_in: 15.6,
      resolution: "1920x1080",
      refresh_rate_hz: 144,
      weight_kg: 2.29,
      os: "Windows 11 Home",
    },
    ports: ["USB-C", "2x USB-A", "HDMI 2.1", "RJ-45 LAN", "3.5 mm audio"],
    use_case_tags: ["gaming", "creator"],
    badges: ["new"],
    variants: [
      { sku: "KL-HP-VICTUS15-A", grade: "A", battery_health_pct: 90, price_inr: 61999, mrp_inr: 119990, stock_qty: 2 },
    ],
  },
  {
    handle: "dell-g15-5510-gtx-1650",
    title: "Dell G15 5510",
    brand: "Dell",
    model: "G15 5510",
    subtitle: "Intel Core i5-10500H · 8 GB RAM · 512 GB SSD · GTX 1650",
    highlight:
      "An affordable entry into gaming with a 120 Hz screen, good for esports and light editing.",
    specs: {
      cpu_brand: "intel",
      cpu_family: "i5",
      cpu_model: "i5-10500H",
      ram_gb: 8,
      ram_type: "DDR4",
      storage_gb: 512,
      storage_type: "SSD",
      gpu_type: "dedicated",
      gpu_model: "NVIDIA GeForce GTX 1650",
      vram_gb: 4,
      screen_size_in: 15.6,
      resolution: "1920x1080",
      refresh_rate_hz: 120,
      weight_kg: 2.44,
      os: "Windows 11 Home",
    },
    ports: ["USB-C", "2x USB-A", "HDMI 2.0", "RJ-45 LAN", "3.5 mm audio"],
    use_case_tags: ["gaming", "student"],
    badges: ["value"],
    variants: [
      { sku: "KL-DELL-G15-C", grade: "C", battery_health_pct: 77, warranty_months: 3, price_inr: 44999, mrp_inr: 89990, stock_qty: 3 },
    ],
  },
  {
    handle: "acer-nitro-5-an515-57",
    title: "Acer Nitro 5 AN515-57",
    brand: "Acer",
    model: "Nitro 5 AN515-57",
    subtitle: "Intel Core i5-11400H · 16 GB RAM · 512 GB SSD · RTX 3050",
    highlight:
      "A gaming laptop with a 144 Hz screen, roomy memory and good cooling for long sessions.",
    specs: {
      cpu_brand: "intel",
      cpu_family: "i5",
      cpu_model: "i5-11400H",
      ram_gb: 16,
      ram_type: "DDR4",
      storage_gb: 512,
      storage_type: "SSD",
      gpu_type: "dedicated",
      gpu_model: "NVIDIA GeForce RTX 3050",
      vram_gb: 4,
      screen_size_in: 15.6,
      resolution: "1920x1080",
      refresh_rate_hz: 144,
      weight_kg: 2.3,
      os: "Windows 11 Home",
    },
    ports: ["USB-C", "3x USB-A", "HDMI 2.0", "RJ-45 LAN", "3.5 mm audio"],
    use_case_tags: ["gaming"],
    badges: [],
    variants: [
      { sku: "KL-ACER-NITRO5-B", grade: "B", battery_health_pct: 84, price_inr: 56999, mrp_inr: 109990, stock_qty: 2 },
    ],
  },
  {
    handle: "asus-tuf-gaming-f15-rtx-3060",
    title: "ASUS TUF Gaming F15",
    brand: "ASUS",
    model: "TUF Gaming F15 FX506HM",
    subtitle: "Intel Core i7-11800H · 16 GB RAM · 512 GB SSD · RTX 3060",
    highlight:
      "A performance-focused gaming and editing machine with RTX 3060 graphics.",
    specs: {
      cpu_brand: "intel",
      cpu_family: "i7",
      cpu_model: "i7-11800H",
      ram_gb: 16,
      ram_type: "DDR4",
      storage_gb: 512,
      storage_type: "SSD",
      gpu_type: "dedicated",
      gpu_model: "NVIDIA GeForce RTX 3060",
      vram_gb: 6,
      screen_size_in: 15.6,
      resolution: "1920x1080",
      refresh_rate_hz: 144,
      weight_kg: 2.3,
      os: "Windows 11 Home",
    },
    ports: ["USB-C (Thunderbolt 4)", "3x USB-A", "HDMI 2.0", "RJ-45 LAN", "3.5 mm audio"],
    use_case_tags: ["gaming", "creator"],
    badges: ["premium"],
    variants: [
      { sku: "KL-ASUS-TUF15-A", grade: "A", battery_health_pct: 86, price_inr: 79999, mrp_inr: 159990, stock_qty: 2 },
    ],
  },
  {
    handle: "apple-macbook-air-m1-2020",
    title: "Apple MacBook Air M1 (2020)",
    brand: "Apple",
    model: "MacBook Air M1",
    subtitle: "Apple M1 · 8 GB unified memory · 256 GB SSD",
    highlight:
      "Silent, light and very long-lasting — a great pick for students and writers on the move.",
    specs: {
      cpu_brand: "apple",
      cpu_family: "M1",
      cpu_model: "Apple M1",
      ram_gb: 8,
      ram_type: "Unified",
      storage_gb: 256,
      storage_type: "SSD",
      gpu_type: "integrated",
      gpu_model: "Apple M1 7-core GPU",
      vram_gb: null,
      screen_size_in: 13.3,
      resolution: "2560x1600",
      refresh_rate_hz: 60,
      weight_kg: 1.29,
      os: "macOS",
    },
    ports: ["2x USB-C (Thunderbolt / USB 4)", "3.5 mm audio"],
    use_case_tags: ["student", "lightweight", "creator"],
    badges: ["bestseller"],
    variants: [
      { sku: "KL-APPLE-AIRM1-A", grade: "A", battery_health_pct: 90, warranty_months: 6, price_inr: 54999, mrp_inr: 99900, stock_qty: 3 },
    ],
  },
  {
    handle: "apple-macbook-pro-13-m1-2020",
    title: "Apple MacBook Pro 13 M1 (2020)",
    brand: "Apple",
    model: "MacBook Pro 13 M1",
    subtitle: "Apple M1 · 8 GB unified memory · 512 GB SSD",
    highlight:
      "A bright Retina display, active cooling and a Touch Bar for creative work on macOS.",
    specs: {
      cpu_brand: "apple",
      cpu_family: "M1",
      cpu_model: "Apple M1",
      ram_gb: 8,
      ram_type: "Unified",
      storage_gb: 512,
      storage_type: "SSD",
      gpu_type: "integrated",
      gpu_model: "Apple M1 8-core GPU",
      vram_gb: null,
      screen_size_in: 13.3,
      resolution: "2560x1600",
      refresh_rate_hz: 60,
      weight_kg: 1.4,
      os: "macOS",
    },
    ports: ["2x USB-C (Thunderbolt / USB 4)", "3.5 mm audio"],
    use_case_tags: ["creator", "lightweight"],
    badges: [],
    variants: [
      { sku: "KL-APPLE-MBP13M1-B", grade: "B", battery_health_pct: 86, warranty_months: 6, price_inr: 72999, mrp_inr: 129900, stock_qty: 1 },
    ],
  },
  {
    handle: "dell-precision-5560-mobile-workstation",
    title: "Dell Precision 5560",
    brand: "Dell",
    model: "Precision 5560",
    subtitle: "Intel Core i7-11850H · 32 GB RAM · 1 TB SSD · RTX A2000",
    highlight:
      "A mobile workstation for heavy CAD, 3D, video editing and data work, with 32 GB memory.",
    specs: {
      cpu_brand: "intel",
      cpu_family: "i7",
      cpu_model: "i7-11850H",
      ram_gb: 32,
      ram_type: "DDR4",
      storage_gb: 1024,
      storage_type: "SSD",
      gpu_type: "dedicated",
      gpu_model: "NVIDIA RTX A2000",
      vram_gb: 4,
      screen_size_in: 15.6,
      resolution: "1920x1200",
      refresh_rate_hz: 60,
      weight_kg: 1.84,
      os: "Windows 11 Pro",
    },
    ports: ["2x USB-C (Thunderbolt 4)", "2x USB-A", "HDMI 2.0", "SD card reader", "3.5 mm audio"],
    use_case_tags: ["creator", "business"],
    badges: ["premium"],
    variants: [
      { sku: "KL-DELL-PREC5560-A", grade: "A", battery_health_pct: 88, price_inr: 94999, mrp_inr: 199990, stock_qty: 1 },
    ],
  },
  {
    handle: "hp-zbook-firefly-14-g8",
    title: "HP ZBook Firefly 14 G8",
    brand: "HP",
    model: "ZBook Firefly 14 G8",
    subtitle: "Intel Core i7-1165G7 · 16 GB RAM · 512 GB SSD · T500",
    highlight:
      "A light 14-inch workstation with dedicated graphics for design and engineering apps.",
    specs: {
      cpu_brand: "intel",
      cpu_family: "i7",
      cpu_model: "i7-1165G7",
      ram_gb: 16,
      ram_type: "DDR4",
      storage_gb: 512,
      storage_type: "SSD",
      gpu_type: "dedicated",
      gpu_model: "NVIDIA T500",
      vram_gb: 4,
      screen_size_in: 14.0,
      resolution: "1920x1080",
      refresh_rate_hz: 60,
      weight_kg: 1.33,
      os: "Windows 11 Pro",
    },
    ports: ["2x USB-C (Thunderbolt 4)", "USB-A", "HDMI 2.0", "microSD", "3.5 mm audio"],
    use_case_tags: ["creator", "business", "lightweight"],
    badges: [],
    variants: [
      { sku: "KL-HP-ZBOOK14-B", grade: "B", battery_health_pct: 82, price_inr: 59999, mrp_inr: 124990, stock_qty: 2 },
    ],
  },
  {
    handle: "lenovo-thinkbook-14-g2",
    title: "Lenovo ThinkBook 14 G2 ITL",
    brand: "Lenovo",
    model: "ThinkBook 14 G2 ITL",
    subtitle: "Intel Core i5-1135G7 · 16 GB RAM · 512 GB SSD",
    highlight:
      "A neat 14-inch laptop for office and college with enough memory to keep many tabs open.",
    specs: {
      cpu_brand: "intel",
      cpu_family: "i5",
      cpu_model: "i5-1135G7",
      ram_gb: 16,
      ram_type: "DDR4",
      storage_gb: 512,
      storage_type: "SSD",
      gpu_type: "integrated",
      gpu_model: "Intel Iris Xe",
      vram_gb: null,
      screen_size_in: 14.0,
      resolution: "1920x1080",
      refresh_rate_hz: 60,
      weight_kg: 1.4,
      os: "Windows 11 Pro",
    },
    ports: ["USB-C", "2x USB-A", "HDMI 1.4", "RJ-45 LAN", "SD card reader", "3.5 mm audio"],
    use_case_tags: ["business", "student"],
    badges: ["new"],
    variants: [
      { sku: "KL-LEN-TB14G2-A", grade: "A", battery_health_pct: 92, price_inr: 35999, mrp_inr: 74990, stock_qty: 4 },
    ],
  },
  {
    handle: "acer-swift-3-sf314",
    title: "Acer Swift 3 SF314",
    brand: "Acer",
    model: "Swift 3 SF314-511",
    subtitle: "Intel Core i5-1135G7 · 16 GB RAM · 512 GB SSD",
    highlight:
      "A 1.2 kg metal-bodied laptop that is easy to carry all day without a heavy charger bag.",
    specs: {
      cpu_brand: "intel",
      cpu_family: "i5",
      cpu_model: "i5-1135G7",
      ram_gb: 16,
      ram_type: "LPDDR4x",
      storage_gb: 512,
      storage_type: "SSD",
      gpu_type: "integrated",
      gpu_model: "Intel Iris Xe",
      vram_gb: null,
      screen_size_in: 14.0,
      resolution: "1920x1080",
      refresh_rate_hz: 60,
      weight_kg: 1.2,
      os: "Windows 11 Home",
    },
    ports: ["USB-C (Thunderbolt 4)", "2x USB-A", "HDMI 2.0", "3.5 mm audio"],
    use_case_tags: ["lightweight", "student", "business"],
    badges: [],
    variants: [
      { sku: "KL-ACER-SWIFT3-A", grade: "A", battery_health_pct: 91, price_inr: 38999, mrp_inr: 79990, stock_qty: 3 },
    ],
  },
  {
    handle: "hp-pavilion-14-i5-12th-gen",
    title: "HP Pavilion 14",
    brand: "HP",
    model: "Pavilion 14-dv2xxx",
    subtitle: "Intel Core i5-1235U · 16 GB RAM · 512 GB SSD",
    highlight:
      "A balanced 14-inch laptop for college and home office with a newer 12th-gen processor.",
    specs: {
      cpu_brand: "intel",
      cpu_family: "i5",
      cpu_model: "i5-1235U",
      ram_gb: 16,
      ram_type: "DDR4",
      storage_gb: 512,
      storage_type: "SSD",
      gpu_type: "integrated",
      gpu_model: "Intel Iris Xe",
      vram_gb: null,
      screen_size_in: 14.0,
      resolution: "1920x1080",
      refresh_rate_hz: 60,
      weight_kg: 1.41,
      os: "Windows 11 Home",
    },
    ports: ["USB-C", "2x USB-A", "HDMI 2.0", "microSD", "3.5 mm audio"],
    use_case_tags: ["student", "lightweight"],
    badges: [],
    variants: [
      { sku: "KL-HP-PAV14-B", grade: "B", battery_health_pct: 85, price_inr: 34999, mrp_inr: 67990, stock_qty: 4 },
    ],
  },
  {
    handle: "dell-latitude-7420-i7",
    title: "Dell Latitude 7420",
    brand: "Dell",
    model: "Latitude 7420",
    subtitle: "Intel Core i7-1185G7 · 16 GB RAM · 512 GB SSD",
    highlight:
      "A premium 1.3 kg business ultrabook with a fast processor and a comfortable 14-inch screen.",
    specs: {
      cpu_brand: "intel",
      cpu_family: "i7",
      cpu_model: "i7-1185G7",
      ram_gb: 16,
      ram_type: "LPDDR4x",
      storage_gb: 512,
      storage_type: "SSD",
      gpu_type: "integrated",
      gpu_model: "Intel Iris Xe",
      vram_gb: null,
      screen_size_in: 14.0,
      resolution: "1920x1080",
      refresh_rate_hz: 60,
      weight_kg: 1.3,
      os: "Windows 11 Pro",
    },
    ports: ["2x USB-C (Thunderbolt 4)", "USB-A", "HDMI 2.0", "microSD", "3.5 mm audio"],
    use_case_tags: ["business", "lightweight"],
    badges: ["bestseller"],
    variants: [
      { sku: "KL-DELL-7420-A", grade: "A", battery_health_pct: 89, price_inr: 46999, mrp_inr: 94990, stock_qty: 3 },
    ],
  },
];

export interface SeedVariantPlan {
  sku: string;
  title: string;
  grade: string;
  battery_health_pct: number;
  warranty_months: number;
  price_inr: number;
  mrp_inr: number;
  stock_qty: number;
  cosmetic_notes: string;
  accessories_included: string[];
}

export function cosmeticNotesForGrade(grade: string, brand: string, model: string): string {
  switch (grade) {
    case "A":
      return `${brand} ${model} — Grade A unit. Faint signs of use on the lid or palm rest visible only under close light; screen and keyboard are clean.`;
    case "B":
      return `${brand} ${model} — Grade B unit. Light scratches or scuffs on the lid or base; screen and keyboard are in good condition.`;
    default:
      return `${brand} ${model} — Grade C unit. Visible cosmetic marks or small dents on the body; screen, keyboard and internals are fully tested.`;
  }
}

export function buildSeedVariantPlans(product: SeedProductInput): SeedVariantPlan[] {
  const gradeDefaults = new Map(SEED_GRADES.map((grade) => [grade.code, grade]));
  return product.variants.map((variant) => {
    const grade = gradeDefaults.get(variant.grade);
    return {
      sku: variant.sku,
      title: `Grade ${variant.grade} · ${product.specs.ram_gb} GB / ${product.specs.storage_gb} GB ${product.specs.storage_type}`,
      grade: variant.grade,
      battery_health_pct: variant.battery_health_pct,
      warranty_months: variant.warranty_months ?? grade?.warranty_months_default ?? 6,
      price_inr: variant.price_inr,
      mrp_inr: variant.mrp_inr,
      stock_qty: variant.stock_qty,
      cosmetic_notes:
        variant.cosmetic_notes ??
        cosmeticNotesForGrade(variant.grade, product.brand, product.model),
      accessories_included: product.accessories_included ?? DEFAULT_ACCESSORIES,
    };
  });
}

export function seedDescription(product: SeedProductInput): string {
  const tags = product.use_case_tags;
  const uses: string[] = [];
  if (tags.includes("gaming")) uses.push("gaming");
  if (tags.includes("student")) uses.push("college work");
  if (tags.includes("business")) uses.push("office work");
  if (tags.includes("creator")) uses.push("creative work");
  if (tags.includes("lightweight")) uses.push("carrying every day");
  const useText = uses.length > 0 ? uses.join(", ") : "everyday work";
  return `${product.highlight} Built for ${useText}. Every Klarone refurbished laptop is cleaned, tested on our hardware checklist, graded honestly and backed by a written warranty. Battery health, cosmetic notes and what is in the box are listed on this page before you buy.`;
}

export function seedSearchSummary(product: SeedProductInput): string {
  const { specs, use_case_tags } = product;
  return `Refurbished ${product.brand} ${product.model} for ${use_case_tags.join(
    ", "
  )} use. ${specs.cpu_family} ${specs.cpu_model}, ${specs.ram_gb} GB ${specs.ram_type} RAM, ${specs.storage_gb} GB ${specs.storage_type}, ${specs.gpu_model} graphics, ${specs.screen_size_in} inch ${specs.resolution} screen, ${specs.weight_kg} kg.`;
}
