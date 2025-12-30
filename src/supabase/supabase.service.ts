import { Injectable } from '@nestjs/common';
import { createClient, SupabaseClient } from '@supabase/supabase-js';

export interface LotRow {
  id: string;
  area_m2: number;
  comments: string | null;
}

export interface LotVendorRow {
  id: string;
  lot_id: string;
  name: string;
  price_usd: number;
  comments: string | null;
}

export interface UnavailableLotRow {
  lot_id: string;
}

@Injectable()
export class SupabaseService {
  private supabase: SupabaseClient;

  constructor() {
    const supabaseUrl = process.env.SUPABASE_URL;
    // Prefer service role key for server-side operations (bypasses RLS)
    // Fall back to anon key if service role key is not available
    const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY;

    console.log('[Supabase] Initializing Supabase client');
    console.log('[Supabase] URL:', supabaseUrl ? '✓ Set' : '✗ Missing');
    console.log('[Supabase] Using:', process.env.SUPABASE_SERVICE_ROLE_KEY ? 'Service Role Key (bypasses RLS)' : 'Anon Key (subject to RLS)');

    if (!supabaseUrl || !supabaseKey) {
      throw new Error('Missing Supabase configuration. Please set SUPABASE_URL and either SUPABASE_SERVICE_ROLE_KEY or SUPABASE_ANON_KEY environment variables.');
    }

    this.supabase = createClient(supabaseUrl, supabaseKey);
    console.log('[Supabase] Client initialized successfully');
  }

  /**
   * Get a lot by ID
   */
  async getLot(lotId: string): Promise<LotRow | null> {
    console.log(`[Supabase] Getting lot: ${lotId}`);
    const { data, error } = await this.supabase
      .from('lots')
      .select('*')
      .eq('id', lotId)
      .single();

    if (error && error.code !== 'PGRST116') {
      console.error(`[Supabase] Error fetching lot ${lotId}:`, error);
      throw new Error(`Error fetching lot: ${error.message}`);
    }

    console.log(`[Supabase] Lot ${lotId}:`, data ? 'Found' : 'Not found');
    return data;
  }

  /**
   * Create a new lot
   */
  async createLot(lotId: string, areaM2: number, comments?: string): Promise<LotRow> {
    console.log(`[Supabase] Creating lot: ${lotId} with area ${areaM2}m²`);
    const { data, error } = await this.supabase
      .from('lots')
      .insert({
        id: lotId,
        area_m2: areaM2,
        comments: comments || null,
      })
      .select()
      .single();

    if (error) {
      console.error(`[Supabase] Error creating lot ${lotId}:`, error);
      throw new Error(`Error creating lot: ${error.message}`);
    }

    console.log(`[Supabase] Successfully created lot: ${lotId}`);
    return data;
  }

  /**
   * Update an existing lot
   */
  async updateLot(lotId: string, updates: { area_m2?: number; comments?: string }): Promise<LotRow> {
    const { data, error } = await this.supabase
      .from('lots')
      .update(updates)
      .eq('id', lotId)
      .select()
      .single();

    if (error) {
      throw new Error(`Error updating lot: ${error.message}`);
    }

    return data;
  }

  /**
   * Upsert a lot (create if doesn't exist, update if exists)
   */
  async upsertLot(lotId: string, areaM2: number, comments?: string): Promise<LotRow> {
    const existingLot = await this.getLot(lotId);
    
    if (existingLot) {
      const updates: { area_m2?: number; comments?: string } = {};
      if (areaM2 !== undefined) updates.area_m2 = areaM2;
      if (comments !== undefined) updates.comments = comments || null;
      return this.updateLot(lotId, updates);
    } else {
      return this.createLot(lotId, areaM2, comments);
    }
  }

  /**
   * Add a vendor to a lot
   * Note: The lot must already exist. Use addOrModifyLot to create a lot with vendors.
   */
  async addVendorToLot(
    lotId: string,
    vendorName: string,
    priceUsd: number,
    comments?: string,
  ): Promise<LotVendorRow> {
    // Verify the lot exists
    const lot = await this.getLot(lotId);
    if (!lot) {
      throw new Error(`Lot ${lotId} does not exist. Lots must be created with at least one vendor. Use add_or_modify_lot to create a new lot with vendors.`);
    }

    const { data, error } = await this.supabase
      .from('lot_vendors')
      .insert({
        lot_id: lotId,
        name: vendorName,
        price_usd: priceUsd,
        comments: comments || null,
      })
      .select()
      .single();

    if (error) {
      throw new Error(`Error adding vendor to lot: ${error.message}`);
    }

    return data;
  }

  /**
   * Get a vendor by lot ID and vendor name (case-insensitive)
   */
  async getVendor(lotId: string, vendorName: string): Promise<LotVendorRow | null> {
    console.log(`[Supabase] Getting vendor "${vendorName}" for lot ${lotId}`);
    
    // First try exact match
    let { data, error } = await this.supabase
      .from('lot_vendors')
      .select('*')
      .eq('lot_id', lotId)
      .eq('name', vendorName)
      .single();

    // If not found, try case-insensitive match
    if (error && error.code === 'PGRST116') {
      console.log(`[Supabase] Exact match not found, trying case-insensitive search`);
      const { data: allVendors } = await this.supabase
        .from('lot_vendors')
        .select('*')
        .eq('lot_id', lotId);

      if (allVendors) {
        const matched = allVendors.find(v => 
          v.name.toLowerCase() === vendorName.toLowerCase()
        );
        if (matched) {
          console.log(`[Supabase] Found case-insensitive match: "${matched.name}"`);
          return matched;
        }
      }
    }

    if (error && error.code !== 'PGRST116') {
      console.error(`[Supabase] Error fetching vendor:`, error);
      throw new Error(`Error fetching vendor: ${error.message}`);
    }

    return data;
  }

  /**
   * Find vendors by lot ID with fuzzy name matching
   */
  async findVendorsByPattern(lotId: string, namePattern: string): Promise<LotVendorRow[]> {
    console.log(`[Supabase] Searching vendors for lot ${lotId} with pattern "${namePattern}"`);
    const { data, error } = await this.supabase
      .from('lot_vendors')
      .select('*')
      .eq('lot_id', lotId)
      .ilike('name', `%${namePattern}%`);

    if (error) {
      console.error(`[Supabase] Error searching vendors:`, error);
      throw new Error(`Error searching vendors: ${error.message}`);
    }

    return data || [];
  }

  /**
   * Update vendor information (case-insensitive name matching)
   */
  async updateVendor(
    lotId: string,
    vendorName: string,
    updates: { price_usd?: number; comments?: string },
  ): Promise<LotVendorRow> {
    console.log(`[Supabase] Updating vendor "${vendorName}" for lot ${lotId}`);
    
    // First, find the vendor with case-insensitive matching
    const vendor = await this.getVendor(lotId, vendorName);
    if (!vendor) {
      // Try fuzzy search
      const fuzzyMatches = await this.findVendorsByPattern(lotId, vendorName);
      if (fuzzyMatches.length === 1) {
        // Use the fuzzy match
        const actualName = fuzzyMatches[0].name;
        console.log(`[Supabase] Using fuzzy match: "${actualName}"`);
        const { data, error } = await this.supabase
          .from('lot_vendors')
          .update(updates)
          .eq('lot_id', lotId)
          .eq('name', actualName)
          .select()
          .single();

        if (error) {
          console.error(`[Supabase] Error updating vendor:`, error);
          throw new Error(`Error updating vendor: ${error.message}`);
        }

        console.log(`[Supabase] Successfully updated vendor "${actualName}"`);
        return data;
      } else if (fuzzyMatches.length > 1) {
        const names = fuzzyMatches.map(v => v.name).join(', ');
        throw new Error(`Multiple vendors found matching "${vendorName}": ${names}. Please be more specific.`);
      } else {
        throw new Error(`Vendor "${vendorName}" not found for lot ${lotId}`);
      }
    }

    // Update using the exact name from the database
    const { data, error } = await this.supabase
      .from('lot_vendors')
      .update(updates)
      .eq('lot_id', lotId)
      .eq('name', vendor.name)
      .select()
      .single();

    if (error) {
      console.error(`[Supabase] Error updating vendor:`, error);
      throw new Error(`Error updating vendor: ${error.message}`);
    }

    console.log(`[Supabase] Successfully updated vendor "${vendor.name}"`);
    return data;
  }

  /**
   * Delete a vendor from a lot (case-insensitive name matching)
   */
  async deleteVendor(lotId: string, vendorName: string): Promise<void> {
    console.log(`[Supabase] Deleting vendor "${vendorName}" from lot ${lotId}`);
    
    // First, find the vendor with case-insensitive matching
    const vendor = await this.getVendor(lotId, vendorName);
    if (!vendor) {
      throw new Error(`Vendor "${vendorName}" not found for lot ${lotId}`);
    }

    const { error } = await this.supabase
      .from('lot_vendors')
      .delete()
      .eq('lot_id', lotId)
      .eq('name', vendor.name);

    if (error) {
      console.error(`[Supabase] Error deleting vendor:`, error);
      throw new Error(`Error deleting vendor: ${error.message}`);
    }

    console.log(`[Supabase] Successfully deleted vendor "${vendor.name}"`);
  }

  /**
   * Add unavailable lots
   */
  async addUnavailableLots(lotIds: string[]): Promise<void> {
    if (lotIds.length === 0) {
      console.log('[Supabase] No lots to mark as unavailable');
      return;
    }

    console.log(`[Supabase] Adding ${lotIds.length} lot(s) to unavailable_lots:`, lotIds);
    const rows = lotIds.map(lotId => ({ lot_id: lotId }));

    const { error } = await this.supabase
      .from('unavailable_lots')
      .upsert(rows, { onConflict: 'lot_id' });

    if (error) {
      console.error('[Supabase] Error adding unavailable lots:', error);
      console.error('[Supabase] Error details:', JSON.stringify(error, null, 2));
      throw new Error(`Error adding unavailable lots: ${error.message}`);
    }

    console.log(`[Supabase] Successfully marked ${lotIds.length} lot(s) as unavailable`);
  }

  /**
   * Remove unavailable lots (mark as available)
   */
  async removeUnavailableLots(lotIds: string[]): Promise<void> {
    if (lotIds.length === 0) {
      console.log('[Supabase] No lots to mark as available');
      return;
    }

    console.log(`[Supabase] Removing ${lotIds.length} lot(s) from unavailable_lots:`, lotIds);

    const { error } = await this.supabase
      .from('unavailable_lots')
      .delete()
      .in('lot_id', lotIds);

    if (error) {
      console.error('[Supabase] Error removing unavailable lots:', error);
      console.error('[Supabase] Error details:', JSON.stringify(error, null, 2));
      throw new Error(`Error removing unavailable lots: ${error.message}`);
    }

    console.log(`[Supabase] Successfully marked ${lotIds.length} lot(s) as available`);
  }

  /**
   * Get all lots
   */
  async getAllLots(): Promise<LotRow[]> {
    const { data, error } = await this.supabase
      .from('lots')
      .select('*')
      .order('id');

    if (error) {
      throw new Error(`Error fetching lots: ${error.message}`);
    }

    return data || [];
  }

  /**
   * Get vendors for a lot
   */
  async getLotVendors(lotId: string): Promise<LotVendorRow[]> {
    const { data, error } = await this.supabase
      .from('lot_vendors')
      .select('*')
      .eq('lot_id', lotId)
      .order('name');

    if (error) {
      throw new Error(`Error fetching lot vendors: ${error.message}`);
    }

    return data || [];
  }

  /**
   * Get unavailable lots
   */
  async getUnavailableLots(): Promise<string[]> {
    console.log('[Supabase] Fetching unavailable lots');
    const { data, error } = await this.supabase
      .from('unavailable_lots')
      .select('lot_id')
      .order('lot_id');

    if (error) {
      console.error('[Supabase] Error fetching unavailable lots:', error);
      throw new Error(`Error fetching unavailable lots: ${error.message}`);
    }

    const lotIds = (data || []).map(row => row.lot_id);
    console.log(`[Supabase] Found ${lotIds.length} unavailable lot(s)`);
    return lotIds;
  }

  /**
   * Delete a lot completely (including all vendors and unavailable status)
   */
  async deleteLot(lotId: string): Promise<void> {
    console.log(`[Supabase] Deleting lot ${lotId} completely`);

    // First, delete all vendors for this lot
    console.log(`[Supabase] Deleting all vendors for lot ${lotId}`);
    const { error: vendorsError } = await this.supabase
      .from('lot_vendors')
      .delete()
      .eq('lot_id', lotId);

    if (vendorsError) {
      console.error('[Supabase] Error deleting vendors:', vendorsError);
      throw new Error(`Error deleting vendors: ${vendorsError.message}`);
    }

    // Remove from unavailable_lots if present
    console.log(`[Supabase] Removing lot ${lotId} from unavailable_lots if present`);
    const { error: unavailableError } = await this.supabase
      .from('unavailable_lots')
      .delete()
      .eq('lot_id', lotId);

    if (unavailableError) {
      console.error('[Supabase] Error removing from unavailable_lots:', unavailableError);
      // Don't throw here, as the lot might not be in unavailable_lots
      console.warn('[Supabase] Continuing despite error removing from unavailable_lots');
    }

    // Finally, delete the lot itself
    console.log(`[Supabase] Deleting lot ${lotId}`);
    const { error: lotError } = await this.supabase
      .from('lots')
      .delete()
      .eq('id', lotId);

    if (lotError) {
      console.error('[Supabase] Error deleting lot:', lotError);
      throw new Error(`Error deleting lot: ${lotError.message}`);
    }

    console.log(`[Supabase] Successfully deleted lot ${lotId} and all associated data`);
  }
}

