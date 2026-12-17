import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { ArchivesService } from './archives.service';
import { SupabaseService } from '../../supabase/supabase.service';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
describe('ArchivesService',()=>{
 const user:AuthenticatedUser={id:'11111111-1111-4111-8111-111111111111',email:'member@example.com',role:'member',accessToken:'token'};
 let service:ArchivesService;let db:any;
 beforeEach(()=>{db={createPublicClient:jest.fn(),createUserClient:jest.fn(),admin:{rpc:jest.fn()}};service=new ArchivesService(db as SupabaseService);});
 it('creates and immediately publishes a story under the verified author id',async()=>{
  const row={id:'22222222-2222-4222-8222-222222222222',author_id:user.id,title:'Story',status:'published'};
  const single=jest.fn().mockResolvedValue({data:row,error:null}),select=jest.fn().mockReturnValue({single}),insert=jest.fn().mockReturnValue({select}),from=jest.fn().mockReturnValue({insert});
  db.createUserClient.mockReturnValue({from});
  const inFn=jest.fn().mockResolvedValue({data:[],error:null}),selectProfiles=jest.fn().mockReturnValue({in:inFn}),fromProfiles=jest.fn().mockReturnValue({select:selectProfiles});
  db.createPublicClient.mockReturnValue({from:fromProfiles});
  const result=await service.create(user,{title:'Story',location:'Lagos',storyYear:2020,category:'football',content:'A sufficiently long athlete story.'});
  expect(insert).toHaveBeenCalledWith(expect.objectContaining({author_id:user.id}));expect(result.data.status).toBe('published');
 });
 it('rejects a cover path outside the caller namespace',async()=>{
  await expect(service.create(user,{title:'Story',location:'Lagos',storyYear:2020,category:'football',content:'A sufficiently long athlete story.',coverImagePath:'archives/other-user/cover.webp'})).rejects.toBeInstanceOf(ForbiddenException);
  expect(db.createUserClient).not.toHaveBeenCalled();
 });
 it('rejects editing another member story',async()=>{
  const maybeSingle=jest.fn().mockResolvedValue({data:{id:'22222222-2222-4222-8222-222222222222',author_id:'33333333-3333-4333-8333-333333333333',status:'published',deleted_at:null},error:null});
  const eq=jest.fn().mockReturnValue({maybeSingle}),select=jest.fn().mockReturnValue({eq}),from=jest.fn().mockReturnValue({select});
  db.createUserClient.mockReturnValue({from});
  await expect(service.update(user,'22222222-2222-4222-8222-222222222222',{title:'Updated story'})).rejects.toBeInstanceOf(ForbiddenException);
 });
 it('rejects an empty update before database access',async()=>{await expect(service.update(user,'22222222-2222-4222-8222-222222222222',{})).rejects.toBeInstanceOf(BadRequestException);});
});
