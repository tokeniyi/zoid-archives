import { BadRequestException } from '@nestjs/common';
import { CategoriesService } from './categories.service';
import { SupabaseService } from '../../supabase/supabase.service';

describe('CategoriesService', () => {
  let service: CategoriesService;
  let query: any;
  let db: any;

  beforeEach(() => {
    query = {
      eq: jest.fn().mockReturnThis(),
      order: jest.fn().mockReturnThis(),
      then: (resolve: (value: unknown) => unknown) => Promise.resolve({
        data: [{ slug: 'rugby', name: 'Rugby', sort_order: 50, community_enabled: true, archives_enabled: false }],
        error: null,
      }).then(resolve),
    };
    db = { createPublicClient: jest.fn().mockReturnValue({ from: jest.fn().mockReturnValue({ select: jest.fn().mockReturnValue(query) }) }) };
    service = new CategoriesService(db as SupabaseService);
  });

  it('returns active categories and filters by the requested section', async () => {
    const result = await service.list('community');
    expect(query.eq).toHaveBeenCalledWith('is_active', true);
    expect(query.eq).toHaveBeenCalledWith('community_enabled', true);
    expect(result.data).toEqual([{ slug: 'rugby', name: 'Rugby', communityEnabled: true, archivesEnabled: false }]);
  });

  it('returns a safe error when the category lookup fails', async () => {
    query.then = (resolve: (value: unknown) => unknown) => Promise.resolve({ data: null, error: { message: 'database failure' } }).then(resolve);
    await expect(service.list()).rejects.toBeInstanceOf(BadRequestException);
  });
});
