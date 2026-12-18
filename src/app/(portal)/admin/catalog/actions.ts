"use server";

import { removeProductImage, uploadProductImage } from "@/modules/catalog/images";

import { redirect } from "next/navigation";
import { requireRole } from "@/modules/auth/session";
import { addCatalogItem, updateCatalogItem } from "@/modules/catalog/admin";

/** TGF-only: the role is checked on the server before any change. */

const str = (f: FormData, k: string) => String(f.get(k) ?? "");
const nullable = (v: string) => (v === "" ? null : v);

function back(clubId: string, result: { ok: boolean; error?: string }, okKey: string): never {
  const base = `/admin/catalog?club=${encodeURIComponent(clubId)}`;
  if (!result.ok) redirect(`${base}&error=${encodeURIComponent(result.error ?? "Something went wrong")}`);
  redirect(`${base}&ok=${okKey}`);
}

export async function addCatalogItemAction(formData: FormData) {
  await requireRole("tgf_admin");
  const clubId = str(formData, "clubId");
  const result = await addCatalogItem({
    clubId,
    teamId: nullable(str(formData, "teamId")),
    title: str(formData, "title"),
    productType: str(formData, "productType"),
    uniformType: nullable(str(formData, "uniformType")),
    sizes: formData.getAll("sizes").map(String),
    basePrice: str(formData, "basePrice") || "0",
    clubPrice: str(formData, "clubPrice"),
    personalizable: formData.get("personalizable") === "on",
    version: nullable(str(formData, "version")),
  });
  back(clubId, result, "product_added");
}

export async function updateCatalogItemAction(formData: FormData) {
  await requireRole("tgf_admin");
  const clubId = str(formData, "clubId");
  const result = await updateCatalogItem({
    itemId: str(formData, "itemId"),
    clubPrice: str(formData, "clubPrice"),
    active: formData.get("active") === "on",
    personalizable: formData.get("personalizable") === "on",
    uniformType: nullable(str(formData, "uniformType")),
    version: nullable(str(formData, "version")),
    variantIds: formData.getAll("variantIds").map(String),
  });
  back(clubId, result, "product_saved");
}

export async function uploadProductImageAction(formData: FormData) {
  await requireRole("tgf_admin");
  const clubId = String(formData.get("clubId") ?? "");
  const file = formData.get("image");
  const result = await uploadProductImage(String(formData.get("productId") ?? ""), file instanceof File ? file : null);
  back(clubId, result, "image_saved");
}

export async function removeProductImageAction(formData: FormData) {
  await requireRole("tgf_admin");
  const clubId = String(formData.get("clubId") ?? "");
  back(clubId, await removeProductImage(String(formData.get("productId") ?? "")), "image_removed");
}
