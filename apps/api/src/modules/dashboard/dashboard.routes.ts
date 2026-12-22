import {
  ApiError,
  DashboardSummary,
  RackView,
  ReferenceData,
  stockStatus,
  type RackShelf,
  type RackStockLine,
} from '@fyp/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { notFound } from '../../plugins/errors';
import { assetSummaryInclude, toAssetSummary } from '../assets/assets.mapper';
import { currentUser } from '../../plugins/session';

export const dashboardRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get(
    '/v1/dashboard/summary',
    {
      schema: {
        tags: ['dashboard'],
        summary: 'Counts for the dashboard KPI cards',
        response: { 200: DashboardSummary },
      },
    },
    async (request) => {
      const orgId = currentUser(request).orgId;
      const now = new Date();
      const [assets, items, totals, shelves] = await Promise.all([
        app.db.asset.findMany({
          where: { orgId },
          select: {
            ownerBusinessId: true,
            state: { select: { status: true, dueBackAt: true, usingBusinessId: true } },
          },
        }),
        app.db.stockItem.findMany({ where: { orgId }, select: { id: true, reorderLevel: true } }),
        app.db.stockLevel.groupBy({
          by: ['stockItemId'],
          where: { stockItem: { orgId } },
          _sum: { qty: true },
        }),
        app.db.storageLocation.count({ where: { kind: 'SHELF', site: { orgId } } }),
      ]);

      const a = {
        total: 0,
        available: 0,
        inUse: 0,
        overdue: 0,
        faulty: 0,
        inRepair: 0,
        lentAcrossBusinesses: 0,
      };
      for (const asset of assets) {
        const status = asset.state?.status ?? 'AVAILABLE';
        if (status === 'RETIRED') continue;
        a.total++;
        if (status === 'AVAILABLE') a.available++;
        if (status === 'FAULTY') a.faulty++;
        if (status === 'IN_REPAIR') a.inRepair++;
        if (status === 'IN_USE') {
          a.inUse++;
          if (asset.state?.dueBackAt && asset.state.dueBackAt < now) a.overdue++;
          if (
            asset.state?.usingBusinessId &&
            asset.state.usingBusinessId !== asset.ownerBusinessId
          ) {
            a.lentAcrossBusinesses++;
          }
        }
      }

      const qtyByItem = new Map(totals.map((t) => [t.stockItemId, t._sum.qty ?? 0]));
      const stock = { items: items.length, low: 0, out: 0 };
      for (const item of items) {
        const status = stockStatus(qtyByItem.get(item.id) ?? 0, item.reorderLevel);
        if (status === 'LOW') stock.low++;
        if (status === 'OUT') stock.out++;
      }

      return { assets: a, stock, shelves };
    },
  );

  app.get(
    '/v1/sites/:id/rack',
    {
      schema: {
        tags: ['dashboard'],
        summary: 'Racks, shelves and bays of a site with the assets and stock kept there',
        params: z.object({ id: z.uuid() }),
        response: { 200: RackView, 404: ApiError },
      },
    },
    async (request) => {
      const orgId = currentUser(request).orgId;
      const site = await app.db.site.findFirst({
        where: { id: request.params.id, orgId },
        select: { id: true, code: true, name: true, type: true },
      });
      if (!site) throw notFound('Site');

      const now = new Date();
      const [locations, assets, levels] = await Promise.all([
        app.db.storageLocation.findMany({
          where: { siteId: site.id },
          orderBy: [{ sortOrder: 'asc' }, { path: 'asc' }],
        }),
        app.db.asset.findMany({
          where: { orgId, homeLocation: { siteId: site.id } },
          include: assetSummaryInclude,
          orderBy: { equipmentCode: 'asc' },
        }),
        app.db.stockLevel.findMany({
          where: { location: { siteId: site.id } },
          include: {
            stockItem: {
              include: { ownerBusiness: { select: { id: true, code: true, name: true } } },
            },
          },
          orderBy: { stockItem: { sku: 'asc' } },
        }),
      ]);

      const assetsByBay = Map.groupBy(assets, (asset) => asset.homeLocationId ?? '');
      const stockByBay = Map.groupBy(levels, (level) => level.locationId);
      const childrenOf = Map.groupBy(
        locations.filter((l) => l.parentId),
        (l) => l.parentId!,
      );

      const shelfView = (shelf: (typeof locations)[number]): RackShelf => {
        const counts = { items: 0, inStore: 0, out: 0, attention: 0, lowStock: 0 };
        const bays = (childrenOf.get(shelf.id) ?? []).map((bay) => {
          const bayAssets = (assetsByBay.get(bay.id) ?? []).map((x) => toAssetSummary(x, now));
          const stock = (stockByBay.get(bay.id) ?? []).map(
            ({ qty, stockItem: s }): RackStockLine => ({
              id: s.id,
              sku: s.sku,
              name: s.name,
              description: s.description,
              unit: s.unit,
              qty,
              maxQty: s.maxQty,
              reorderLevel: s.reorderLevel,
              status: stockStatus(qty, s.reorderLevel),
              colour: s.colour,
              owner: s.ownerBusiness,
            }),
          );
          for (const x of bayAssets) {
            counts.items++;
            if (x.status === 'AVAILABLE') counts.inStore++;
            if (x.status === 'IN_USE') counts.out++;
            if (x.status === 'FAULTY' || x.status === 'IN_REPAIR' || x.overdue) counts.attention++;
          }
          for (const line of stock) {
            counts.items++;
            if (line.qty > 0) counts.inStore++;
            if (line.status !== 'OK') counts.lowStock++;
          }
          return { id: bay.id, code: bay.code, path: bay.path, assets: bayAssets, stock };
        });
        return {
          id: shelf.id,
          code: shelf.code,
          name: shelf.name,
          description: shelf.description,
          path: shelf.path,
          bays,
          counts,
        };
      };

      const racks = locations
        .filter((l) => l.kind === 'RACK')
        .map((rack) => ({
          id: rack.id,
          code: rack.code,
          name: rack.name,
          shelves: (childrenOf.get(rack.id) ?? []).filter((s) => s.kind === 'SHELF').map(shelfView),
        }));
      return { site, racks };
    },
  );

  app.get(
    '/v1/reference',
    {
      schema: {
        tags: ['dashboard'],
        summary: 'Businesses, sites and active people, for filters and dialogs',
        response: { 200: ReferenceData },
      },
    },
    async (request) => {
      const orgId = currentUser(request).orgId;
      const [org, businesses, sites, people] = await Promise.all([
        app.db.organisation.findUniqueOrThrow({
          where: { id: orgId },
          select: { id: true, slug: true, name: true },
        }),
        app.db.business.findMany({
          where: { orgId },
          select: { id: true, code: true, name: true, colour: true },
          orderBy: { name: 'asc' },
        }),
        app.db.site.findMany({
          where: { orgId },
          select: { id: true, code: true, name: true, type: true, operatingBusinessId: true },
          orderBy: { name: 'asc' },
        }),
        app.db.person.findMany({
          where: { orgId, active: true },
          select: { id: true, displayName: true, jobTitle: true, homeBusinessId: true },
          orderBy: { displayName: 'asc' },
        }),
      ]);
      return {
        org,
        businesses,
        sites,
        people: people.map(({ displayName, ...p }) => ({ ...p, name: displayName })),
      };
    },
  );
};
