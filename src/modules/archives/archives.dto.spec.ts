import 'reflect-metadata';
import { validate } from 'class-validator';
import { CreateArchiveStoryDto, UpdateArchiveStoryDto } from './archives.dto';
import { CreateReportDto, ReviewReportDto } from '../reports/reports.dto';

describe('Phase 4 DTO validation',()=>{
 it('accepts a valid Archive submission',async()=>{
  const dto=Object.assign(new CreateArchiveStoryDto(),{title:'Athlete story',location:'Lagos',storyYear:2020,category:'football',content:'A sufficiently detailed athlete story.'});
  expect(await validate(dto)).toHaveLength(0);
 });
 it('rejects general as a stored Archive category',async()=>{
  const dto=Object.assign(new CreateArchiveStoryDto(),{title:'Athlete story',location:'Lagos',storyYear:2020,category:'general',content:'A sufficiently detailed athlete story.'});
  expect((await validate(dto)).some(e=>e.property==='category')).toBe(true);
 });
 it('rejects fields that could spoof author or moderation state',async()=>{
  const dto=Object.assign(new UpdateArchiveStoryDto(),{authorId:'22222222-2222-4222-8222-222222222222',status:'removed'});
  expect((await validate(dto,{whitelist:true,forbidNonWhitelisted:true})).length).toBeGreaterThan(0);
 });
 it('rejects unsupported report target types',async()=>{
  const dto=Object.assign(new CreateReportDto(),{targetType:'event',targetId:'22222222-2222-4222-8222-222222222222',reason:'Spam'});
  expect((await validate(dto)).some(e=>e.property==='targetType')).toBe(true);
 });
 it('rejects unsupported report review statuses',async()=>{
  const dto=Object.assign(new ReviewReportDto(),{status:'deleted'});
  expect((await validate(dto)).some(e=>e.property==='status')).toBe(true);
 });
});
