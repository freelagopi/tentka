import { Request, Response } from 'express';
import { asyncHandler } from '../../utils/asyncHandler';
import {
  discoverNearbyVendors,
  getFeaturedMarketplaceItems,
  getPublicVendorStorefront,
} from './discovery.service';
import { FeaturedDiscoveryQuery, NearbyDiscoveryQuery } from './discovery.validation';

export const nearbyDiscoveryController = asyncHandler(async (req: Request, res: Response) => {
  const query = req.query as unknown as NearbyDiscoveryQuery;
  const result = await discoverNearbyVendors(query);

  res.status(200).json({
    success: true,
    message: 'Nearby approved tent houses retrieved',
    data: result.items,
    meta: result.meta,
  });
});

export const featuredDiscoveryController = asyncHandler(async (req: Request, res: Response) => {
  const query = req.query as unknown as FeaturedDiscoveryQuery;
  const data = await getFeaturedMarketplaceItems(query);

  res.status(200).json({
    success: true,
    message: 'Featured marketplace equipment and packages retrieved',
    data,
  });
});

export const vendorStorefrontController = asyncHandler(async (req: Request, res: Response) => {
  const { startDate, endDate, categoryId } = req.query as {
    startDate?: string;
    endDate?: string;
    categoryId?: string;
  };

  const data = await getPublicVendorStorefront({
    slug: req.params.slug,
    startDate,
    endDate,
    categoryId,
  });

  res.status(200).json({
    success: true,
    message: 'Vendor storefront retrieved',
    data,
  });
});
