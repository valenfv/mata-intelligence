import { Injectable } from '@nestjs/common';
import { SupabaseService } from '../supabase/supabase.service';

@Injectable()
export class LotToolsService {
  constructor(private readonly supabaseService: SupabaseService) {}

  /**
   * Tool: Add or modify lot data
   * If lot exists, update it with new data
   * If lot does not exist, create it (REQUIRES vendors for new lots)
   */
  async addOrModifyLot(params: {
    lotId: string;
    areaM2?: number;
    comments?: string;
    vendors?: Array<{
      name: string;
      priceUsd: number;
      comments?: string;
    }>;
  }): Promise<string> {
    console.log('[LotTools] addOrModifyLot called with params:', params);
    try {
      const { lotId, areaM2, comments, vendors } = params;

      if (!lotId) {
        console.error('[LotTools] Error: lotId is required');
        return 'Error: lotId is required';
      }

      // Check if lot exists
      const existingLot = await this.supabaseService.getLot(lotId);
      const isNewLot = !existingLot;

      // If creating a new lot, areaM2 and vendors are REQUIRED
      if (isNewLot) {
        if (areaM2 === undefined || areaM2 === null) {
          console.error('[LotTools] Error: Cannot create a new lot without areaM2. Area in square meters is required for new lots.');
          return 'Error: Cannot create a new lot without areaM2. The area in square meters is required when creating a new lot. Please provide the area (e.g., areaM2: 100).';
        }

        if (areaM2 <= 0) {
          console.error('[LotTools] Error: areaM2 must be greater than 0');
          return 'Error: areaM2 must be greater than 0. Please provide a valid area in square meters.';
        }

        if (!vendors || vendors.length === 0) {
          console.error('[LotTools] Error: Cannot create a new lot without vendors. Vendors are required for new lots.');
          return 'Error: Cannot create a new lot without vendors. For data integrity, all lots must have at least one vendor. Please provide vendors when creating a new lot. Use the format: vendors: [{name: "VendorName", priceUsd: 50000, comments: "optional"}]';
        }

        // Validate vendor data
        for (const vendor of vendors) {
          if (!vendor.name || vendor.priceUsd === undefined) {
            return 'Error: Each vendor must have a name and priceUsd';
          }
        }
      }

      // Create or update the lot
      const finalAreaM2 = isNewLot ? areaM2! : (areaM2 ?? existingLot?.area_m2);
      console.log(`[LotTools] ${isNewLot ? 'Creating' : 'Updating'} lot ${lotId} with area ${finalAreaM2}m²`);
      const lot = await this.supabaseService.upsertLot(
        lotId,
        finalAreaM2 ?? existingLot!.area_m2,
        comments,
      );

      // If new lot, check if it's in unavailable_lots and remove it
      if (isNewLot) {
        try {
          const unavailableLots = await this.supabaseService.getUnavailableLots();
          if (unavailableLots.includes(lotId)) {
            console.log(`[LotTools] Lot ${lotId} was in unavailable_lots, removing it`);
            await this.supabaseService.removeUnavailableLots([lotId]);
          }
        } catch (error: any) {
          // Log but don't fail if we can't check/remove from unavailable_lots
          console.warn(`[LotTools] Could not check/remove from unavailable_lots: ${error.message}`);
        }
      }

      // If new lot, add all vendors
      if (isNewLot && vendors && vendors.length > 0) {
        console.log(`[LotTools] Adding ${vendors.length} vendor(s) to new lot ${lotId}`);
        for (const vendor of vendors) {
          await this.supabaseService.addVendorToLot(
            lotId,
            vendor.name,
            vendor.priceUsd,
            vendor.comments,
          );
        }
      }

      const result = isNewLot
        ? `Successfully created lot **${lotId}** with area ${lot.area_m2}m²${lot.comments ? ` and comments: ${lot.comments}` : ''} and ${vendors!.length} vendor(s)`
        : `Successfully updated lot **${lotId}** with area ${lot.area_m2}m²${lot.comments ? ` and comments: ${lot.comments}` : ''}`;
      
      console.log('[LotTools] Success:', result);
      return result;
    } catch (error: any) {
      console.error('[LotTools] Error in addOrModifyLot:', error);
      return `Error: ${error.message}`;
    }
  }

  /**
   * Tool: Add vendor to lot
   * Creates the lot if it doesn't exist, then adds the vendor
   */
  async addVendorToLot(params: {
    lotId: string;
    vendorName: string;
    priceUsd: number;
    comments?: string;
  }): Promise<string> {
    console.log('[LotTools] addVendorToLot called with params:', params);
    try {
      const { lotId, vendorName, priceUsd, comments } = params;

      if (!lotId || !vendorName || priceUsd === undefined) {
        console.error('[LotTools] Error: Missing required parameters');
        return 'Error: lotId, vendorName, and priceUsd are required';
      }

      console.log(`[LotTools] Adding vendor "${vendorName}" to lot ${lotId} with price $${priceUsd}`);
      const vendor = await this.supabaseService.addVendorToLot(
        lotId,
        vendorName,
        priceUsd,
        comments,
      );

      const result = `Successfully added vendor "${vendorName}" to lot ${lotId} with price $${priceUsd}${comments ? ` and comments: ${comments}` : ''}`;
      console.log('[LotTools] Success:', result);
      return result;
    } catch (error: any) {
      console.error('[LotTools] Error in addVendorToLot:', error);
      return `Error: ${error.message}`;
    }
  }

  /**
   * Tool: Update vendor information
   * Updates price and/or comments for an existing vendor
   * Note: The vendor name should match exactly (case-insensitive) with an existing vendor
   */
  async updateVendor(params: {
    lotId: string;
    vendorName: string;
    priceUsd?: number;
    comments?: string;
  }): Promise<string> {
    console.log('[LotTools] updateVendor called with params:', params);
    try {
      const { lotId, vendorName, priceUsd, comments } = params;

      if (!lotId || !vendorName) {
        console.error('[LotTools] Error: lotId and vendorName are required');
        return 'Error: lotId and vendorName are required';
      }

      if (priceUsd === undefined && comments === undefined) {
        console.error('[LotTools] Error: At least one of priceUsd or comments must be provided');
        return 'Error: At least one of priceUsd or comments must be provided';
      }

      const updates: { price_usd?: number; comments?: string } = {};
      if (priceUsd !== undefined) updates.price_usd = priceUsd;
      if (comments !== undefined) updates.comments = comments || null;

      console.log(`[LotTools] Updating vendor "${vendorName}" for lot ${lotId}`);
      
      try {
        const vendor = await this.supabaseService.updateVendor(lotId, vendorName, updates);
        const actualVendorName = vendor.name;
        
        const result = `Successfully updated vendor **"${actualVendorName}"** for lot **${lotId}**${priceUsd !== undefined ? ` with new price $${priceUsd.toLocaleString()}` : ''}${comments !== undefined ? ` and comments: ${comments || 'removed'}` : ''}`;
        console.log('[LotTools] Success:', result);
        return result;
      } catch (error: any) {
        // If vendor not found, try to get list of vendors for helpful error message
        if (error.message.includes('not found')) {
          try {
            const vendors = await this.supabaseService.getLotVendors(lotId);
            if (vendors.length > 0) {
              const vendorNames = vendors.map(v => `"${v.name}"`).join(', ');
              return `Vendor **"${vendorName}"** not found for lot **${lotId}**. Available vendors: ${vendorNames}`;
            } else {
              return `Vendor **"${vendorName}"** not found for lot **${lotId}**. This lot has no vendors.`;
            }
          } catch (listError: any) {
            // Fall through to original error
          }
        }
        throw error;
      }
    } catch (error: any) {
      console.error('[LotTools] Error in updateVendor:', error);
      return `Error: ${error.message}`;
    }
  }

  /**
   * Tool: Delete vendor from lot
   */
  async deleteVendor(params: {
    lotId: string;
    vendorName: string;
  }): Promise<string> {
    console.log('[LotTools] deleteVendor called with params:', params);
    try {
      const { lotId, vendorName } = params;

      if (!lotId || !vendorName) {
        console.error('[LotTools] Error: lotId and vendorName are required');
        return 'Error: lotId and vendorName are required';
      }

      console.log(`[LotTools] Deleting vendor "${vendorName}" from lot ${lotId}`);
      await this.supabaseService.deleteVendor(lotId, vendorName);

      const result = `Successfully deleted vendor "${vendorName}" from lot ${lotId}`;
      console.log('[LotTools] Success:', result);
      return result;
    } catch (error: any) {
      console.error('[LotTools] Error in deleteVendor:', error);
      return `Error: ${error.message}`;
    }
  }

  /**
   * Tool: Add unavailable lots
   */
  async addUnavailableLots(params: { lotIds: string[] }): Promise<string> {
    console.log('[LotTools] addUnavailableLots called with params:', params);
    try {
      const { lotIds } = params;

      if (!lotIds || !Array.isArray(lotIds) || lotIds.length === 0) {
        console.error('[LotTools] Error: lotIds must be a non-empty array');
        return 'Error: lotIds must be a non-empty array';
      }

      console.log(`[LotTools] Marking ${lotIds.length} lot(s) as unavailable:`, lotIds);
      await this.supabaseService.addUnavailableLots(lotIds);

      const result = `Successfully marked ${lotIds.length} lot(s) as unavailable: ${lotIds.join(', ')}`;
      console.log('[LotTools] Success:', result);
      return result;
    } catch (error: any) {
      console.error('[LotTools] Error in addUnavailableLots:', error);
      return `Error: ${error.message}`;
    }
  }

  /**
   * Tool: Remove unavailable lots (mark as available)
   */
  async removeUnavailableLots(params: { lotIds: string[] }): Promise<string> {
    console.log('[LotTools] removeUnavailableLots called with params:', params);
    try {
      const { lotIds } = params;

      if (!lotIds || !Array.isArray(lotIds) || lotIds.length === 0) {
        console.error('[LotTools] Error: lotIds must be a non-empty array');
        return 'Error: lotIds must be a non-empty array';
      }

      console.log(`[LotTools] Marking ${lotIds.length} lot(s) as available:`, lotIds);
      await this.supabaseService.removeUnavailableLots(lotIds);

      const result = `Successfully marked ${lotIds.length} lot(s) as available: ${lotIds.join(', ')}`;
      console.log('[LotTools] Success:', result);
      return result;
    } catch (error: any) {
      console.error('[LotTools] Error in removeUnavailableLots:', error);
      return `Error: ${error.message}`;
    }
  }

  /**
   * Tool: Get lot information
   */
  async getLotInfo(params: { lotId: string }): Promise<string> {
    console.log('[LotTools] getLotInfo called with params:', params);
    try {
      const { lotId } = params;

      if (!lotId) {
        return 'Error: lotId is required';
      }

      const lot = await this.supabaseService.getLot(lotId);
      if (!lot) {
        return `Lot **${lotId}** not found.`;
      }

      const vendors = await this.supabaseService.getLotVendors(lotId);
      const unavailableLots = await this.supabaseService.getUnavailableLots();
      const isUnavailable = unavailableLots.includes(lotId);

      let markdown = `## Lot ${lotId}\n\n`;
      markdown += `**Area:** ${lot.area_m2} m²\n`;
      if (lot.comments) {
        markdown += `**Comments:** ${lot.comments}\n`;
      }
      markdown += `**Status:** ${isUnavailable ? '❌ Unavailable' : '✅ Available'}\n\n`;

      if (vendors.length > 0) {
        markdown += `### Vendors (${vendors.length})\n\n`;
        vendors.forEach((vendor, index) => {
          markdown += `${index + 1}. **${vendor.name}** - $${vendor.price_usd.toLocaleString()}`;
          if (vendor.comments) {
            markdown += `\n   _${vendor.comments}_`;
          }
          markdown += '\n';
        });
      } else {
        markdown += `_No vendors for this lot._\n`;
      }

      console.log('[LotTools] Successfully retrieved lot info');
      return markdown;
    } catch (error: any) {
      console.error('[LotTools] Error in getLotInfo:', error);
      return `Error: ${error.message}`;
    }
  }

  /**
   * Tool: List all lots
   */
  async listLots(params?: { includeUnavailable?: boolean }): Promise<string> {
    console.log('[LotTools] listLots called with params:', params);
    try {
      const lots = await this.supabaseService.getAllLots();
      const unavailableLots = await this.supabaseService.getUnavailableLots();
      const includeUnavailable = params?.includeUnavailable ?? true;

      if (lots.length === 0) {
        return 'No lots found.';
      }

      let markdown = `## All Lots (${lots.length})\n\n`;

      const availableLots = lots.filter(lot => !unavailableLots.includes(lot.id));
      const unavailableLotsList = lots.filter(lot => unavailableLots.includes(lot.id));

      if (availableLots.length > 0) {
        markdown += `### ✅ Available Lots (${availableLots.length})\n\n`;
        availableLots.forEach(lot => {
          markdown += `- **${lot.id}** - ${lot.area_m2} m²`;
          if (lot.comments) {
            markdown += ` - ${lot.comments}`;
          }
          markdown += '\n';
        });
        markdown += '\n';
      }

      if (includeUnavailable && unavailableLotsList.length > 0) {
        markdown += `### ❌ Unavailable Lots (${unavailableLotsList.length})\n\n`;
        unavailableLotsList.forEach(lot => {
          markdown += `- **${lot.id}** - ${lot.area_m2} m²`;
          if (lot.comments) {
            markdown += ` - ${lot.comments}`;
          }
          markdown += '\n';
        });
      }

      console.log('[LotTools] Successfully listed lots');
      return markdown;
    } catch (error: any) {
      console.error('[LotTools] Error in listLots:', error);
      return `Error: ${error.message}`;
    }
  }

  /**
   * Tool: Get unavailable lots
   */
  async getUnavailableLots(): Promise<string> {
    console.log('[LotTools] getUnavailableLots called');
    try {
      const unavailableLots = await this.supabaseService.getUnavailableLots();

      if (unavailableLots.length === 0) {
        return 'No unavailable lots.';
      }

      let markdown = `## Unavailable Lots (${unavailableLots.length})\n\n`;
      unavailableLots.forEach(lotId => {
        markdown += `- **${lotId}**\n`;
      });

      console.log('[LotTools] Successfully retrieved unavailable lots');
      return markdown;
    } catch (error: any) {
      console.error('[LotTools] Error in getUnavailableLots:', error);
      return `Error: ${error.message}`;
    }
  }

  /**
   * Tool: Search lots by ID pattern
   */
  async searchLots(params: { pattern?: string }): Promise<string> {
    console.log('[LotTools] searchLots called with params:', params);
    try {
      const lots = await this.supabaseService.getAllLots();
      const unavailableLots = await this.supabaseService.getUnavailableLots();
      const pattern = params?.pattern?.toLowerCase() || '';

      let filteredLots = lots;
      if (pattern) {
        filteredLots = lots.filter(lot => 
          lot.id.toLowerCase().includes(pattern)
        );
      }

      if (filteredLots.length === 0) {
        return pattern 
          ? `No lots found matching "${pattern}".`
          : 'No lots found.';
      }

      let markdown = `## Search Results (${filteredLots.length})\n\n`;
      filteredLots.forEach(lot => {
        const isUnavailable = unavailableLots.includes(lot.id);
        markdown += `- **${lot.id}** ${isUnavailable ? '❌' : '✅'} - ${lot.area_m2} m²`;
        if (lot.comments) {
          markdown += ` - ${lot.comments}`;
        }
        markdown += '\n';
      });

      console.log('[LotTools] Successfully searched lots');
      return markdown;
    } catch (error: any) {
      console.error('[LotTools] Error in searchLots:', error);
      return `Error: ${error.message}`;
    }
  }

  /**
   * Tool: Delete lot completely (including all vendors and unavailable status)
   */
  async deleteLot(params: { lotId: string }): Promise<string> {
    console.log('[LotTools] deleteLot called with params:', params);
    try {
      const { lotId } = params;

      if (!lotId) {
        console.error('[LotTools] Error: lotId is required');
        return 'Error: lotId is required';
      }

      // Check if lot exists first
      const lot = await this.supabaseService.getLot(lotId);
      if (!lot) {
        return `Lot **${lotId}** not found.`;
      }

      // Get vendors count before deletion for the message
      const vendors = await this.supabaseService.getLotVendors(lotId);
      const vendorCount = vendors.length;

      console.log(`[LotTools] Deleting lot ${lotId} with ${vendorCount} vendor(s)`);
      await this.supabaseService.deleteLot(lotId);

      const result = `Successfully deleted lot **${lotId}** and all associated data${vendorCount > 0 ? ` (including ${vendorCount} vendor${vendorCount > 1 ? 's' : ''})` : ''}.`;
      console.log('[LotTools] Success:', result);
      return result;
    } catch (error: any) {
      console.error('[LotTools] Error in deleteLot:', error);
      return `Error: ${error.message}`;
    }
  }
}

