import type { Wish } from "./wishlist";

export const demoWishes = [
  {
    "id": "c455d91b-ece7-4cc4-80d6-000000000001",
    "title": "PC gamer con RTX 5070 Ti",
    "notes": "Comparar una PC armada con el costo de comprar piezas por separado.",
    "categories": [
      "Tecnología"
    ],
    "currency": "PEN",
    "price_min_cents": 600000,
    "price_max_cents": 850000,
    "links": [
      "https://www.amazon.com/s?k=RTX+5070+Ti+gaming+PC",
      "https://listado.mercadolibre.com.pe/pc-gamer-rtx-5070-ti",
      "https://www.ebay.com/sch/i.html?_nkw=rtx+5070+ti"
    ],
    "image_url": "/wishlist/demo/pc.webp",
    "acquired_at": null,
    "created_at": "2026-11-27T00:00:00Z"
  },
  {
    "id": "c455d91b-ece7-4cc4-80d6-000000000003",
    "title": "Dos monitores OLED",
    "notes": "Rango por el par. Comparar 27 pulgadas y soporte VESA.",
    "categories": [
      "Tecnología"
    ],
    "currency": "PEN",
    "price_min_cents": 480000,
    "price_max_cents": 720000,
    "links": [
      "https://www.amazon.com/s?k=27+inch+OLED+gaming+monitor",
      "https://listado.mercadolibre.com.pe/monitor-oled-27",
      "https://www.aliexpress.com/"
    ],
    "image_url": "/wishlist/demo/monitores.webp",
    "acquired_at": null,
    "created_at": "2026-11-26T23:58:00Z"
  },
  {
    "id": "c455d91b-ece7-4cc4-80d6-000000000004",
    "title": "MacBook",
    "notes": "Definir tamaño, memoria y almacenamiento.",
    "categories": [
      "Tecnología"
    ],
    "currency": "PEN",
    "price_min_cents": 380000,
    "price_max_cents": 650000,
    "links": [
      "https://www.amazon.com/s?k=MacBook",
      "https://listado.mercadolibre.com.pe/macbook"
    ],
    "image_url": "/wishlist/demo/macbook.webp",
    "acquired_at": null,
    "created_at": "2026-11-26T23:57:00Z"
  },
  {
    "id": "c455d91b-ece7-4cc4-80d6-000000000007",
    "title": "NAS",
    "notes": "Caja de cuatro bahías. Cotizar los discos por separado.",
    "categories": [
      "Tecnología"
    ],
    "currency": "PEN",
    "price_min_cents": 120000,
    "price_max_cents": 230000,
    "links": [
      "https://www.amazon.com/s?k=4+bay+NAS",
      "https://listado.mercadolibre.com.pe/nas-4-bahias"
    ],
    "image_url": "/wishlist/demo/nas.webp",
    "acquired_at": null,
    "created_at": "2026-11-26T23:54:00Z"
  }
] satisfies Omit<Wish, "position">[];
