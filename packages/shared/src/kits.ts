import { z } from 'zod';
import { AssetSummary } from './assets';

const Ref = z.object({ id: z.string(), name: z.string() });
const BusinessRef = Ref.extend({ code: z.string() });

export const KitState = z.enum(['READY', 'OUT']);
export type KitState = z.infer<typeof KitState>;

export const KitLineView = z.object({
  id: z.string(),
  asset: AssetSummary.nullable(),
  stockItem: z
    .object({ id: z.string(), sku: z.string(), name: z.string(), unit: z.string() })
    .nullable(),
  qty: z.number().int(),
});
export type KitLineView = z.infer<typeof KitLineView>;

/** A kit ("crate"): a named set of assets and stock that goes out and comes back together. */
export const KitView = z.object({
  id: z.string(),
  name: z.string(),
  colour: z.string().nullable(),
  state: KitState,
  lead: Ref.nullable(),
  forBusiness: BusinessRef.nullable(),
  outAt: z.iso.datetime().nullable(),
  dueBackAt: z.iso.datetime().nullable(),
  overdue: z.boolean(),
  lines: z.array(KitLineView),
});
export type KitView = z.infer<typeof KitView>;

export const CreateKitRequest = z.object({
  name: z.string().trim().min(1).max(100),
  leadPersonId: z.uuid().optional(),
  forBusinessId: z.uuid().optional(),
  colour: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .optional(),
});
export type CreateKitRequest = z.infer<typeof CreateKitRequest>;

export const AddKitLineRequest = z.union([
  z.object({ assetId: z.uuid() }),
  z.object({ stockItemId: z.uuid(), qty: z.number().int().min(1).max(100_000) }),
]);
export type AddKitLineRequest = z.infer<typeof AddKitLineRequest>;

/** POST /v1/kits/:id/out — lead and business default to the kit's own. */
export const KitOutRequest = z.object({
  leadPersonId: z.uuid().optional(),
  forBusinessId: z.uuid().optional(),
  toSiteId: z.uuid().optional(),
  dueBackAt: z.iso.datetime().optional(),
  note: z.string().max(500).optional(),
});
export type KitOutRequest = z.infer<typeof KitOutRequest>;

/** POST /v1/kits/:id/in — consumables are used up unless returned here. */
export const KitInRequest = z.object({
  returns: z
    .array(z.object({ stockItemId: z.uuid(), qty: z.number().int().min(1) }))
    .max(200)
    .default([]),
  note: z.string().max(500).optional(),
});
export type KitInRequest = z.infer<typeof KitInRequest>;

export const KitActionResponse = z.object({
  kit: KitView,
  eventIds: z.array(z.string()),
  replayed: z.boolean(),
});
export type KitActionResponse = z.infer<typeof KitActionResponse>;
