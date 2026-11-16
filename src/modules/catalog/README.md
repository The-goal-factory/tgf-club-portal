# catalog

Fase 3 del plan. Este módulo va a:

- Sincronizar productos y variantes desde Shopify (`products`, `product_variants`) usando
  `shopifyGraphQL` de `@/modules/shopify/client`. Solo se importan los productos con una
  etiqueta de club (`club:<slug>`), porque el portal solo trabaja con productos exclusivos.
- Gestionar el catálogo privado de cada club (`club_catalog_items`) y las tallas aprobadas
  (`club_catalog_variants`), con el precio especial del club.

Las tablas y los permisos ya existen en `supabase/migrations`.
