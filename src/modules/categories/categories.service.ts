import { BadRequestException, Injectable } from '@nestjs/common';
import { SupabaseService } from '../../supabase/supabase.service';

@Injectable()
export class CategoriesService {
  constructor(private readonly db: SupabaseService) {}

  async list(section?: 'community' | 'archives') {
    let query = this.db.createPublicClient().from('sport_categories')
      .select('slug,name,sort_order,community_enabled,archives_enabled')
      .eq('is_active', true)
      .order('sort_order', { ascending: true })
      .order('name', { ascending: true });

    if (section === 'community') query = query.eq('community_enabled', true);
    if (section === 'archives') query = query.eq('archives_enabled', true);

    const { data, error } = await query;
    if (error) throw new BadRequestException('Unable to retrieve sport categories.');

    return {
      data: (data ?? []).map((category) => ({
        slug: category.slug,
        name: category.name,
        communityEnabled: category.community_enabled,
        archivesEnabled: category.archives_enabled,
      })),
    };
  }
}
