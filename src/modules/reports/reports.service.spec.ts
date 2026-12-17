import { ReportsService } from './reports.service';
import { SupabaseService } from '../../supabase/supabase.service';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
describe('ReportsService',()=>{
 const user:AuthenticatedUser={id:'11111111-1111-4111-8111-111111111111',email:'member@example.com',role:'member',accessToken:'token'};
 let service:ReportsService;let db:any;
 beforeEach(()=>{db={createPublicClient:jest.fn(),createUserClient:jest.fn(),admin:{rpc:jest.fn()}};service=new ReportsService(db as SupabaseService);});
 it('derives the reporter identity from the verified user',async()=>{
  const insert=jest.fn().mockResolvedValue({error:null}),from=jest.fn().mockReturnValue({insert});db.createUserClient.mockReturnValue({from});
  const maybeSingle=jest.fn().mockResolvedValue({data:{id:'22222222-2222-4222-8222-222222222222'},error:null});
  const is=jest.fn().mockReturnValue({maybeSingle}),eqDeleted=jest.fn().mockReturnValue({is}),eqStatus=jest.fn().mockReturnValue({eq:eqDeleted}),eqId=jest.fn().mockReturnValue({eq:eqStatus}),select=jest.fn().mockReturnValue({eq:eqId}),fromTarget=jest.fn().mockReturnValue({select});db.createPublicClient.mockReturnValue({from:fromTarget});
  await service.create(user,{targetType:'post',targetId:'22222222-2222-4222-8222-222222222222',reason:'Spam'});
  expect(insert).toHaveBeenCalledWith(expect.objectContaining({reporter_id:user.id}));
 });
 it('rejects an unsupported moderation target before using the privileged client',async()=>{
  await expect(service.moderate(user,'other','22222222-2222-4222-8222-222222222222',{reason:'Policy violation'},'remove')).rejects.toThrow();
  expect(db.admin.rpc).not.toHaveBeenCalled();
 });
});
