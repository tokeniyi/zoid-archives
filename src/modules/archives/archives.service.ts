import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { SupabaseService } from '../../supabase/supabase.service';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { CreateArchiveCommentDto, CreateArchiveStoryDto, ListArchivesQueryDto, UpdateArchiveStoryDto } from './archives.dto';

const FIELDS='id,author_id,title,location,story_year,category,kit,pull_quote,content,cover_image_path,status,featured,created_at,updated_at';
const COMMENTS='id,story_id,author_id,content,status,created_at,updated_at';
type Interaction='archive_likes'|'archive_bookmarks';
@Injectable()
export class ArchivesService {
  constructor(private readonly db: SupabaseService) {}
  async list(q: ListArchivesQueryDto, viewer?: AuthenticatedUser) {
    const limit=q.limit??20, asc=q.sort==='oldest';
    let b=this.db.createPublicClient().from('archive_stories').select(FIELDS).eq('status','published').is('deleted_at',null)
      .order('created_at',{ascending:asc}).order('id',{ascending:asc}).limit(limit+1);
    if(q.category&&q.category!=='general') b=b.eq('category',q.category);
    if(q.authorId) b=b.eq('author_id',q.authorId);
    if(q.q?.trim()) b=b.ilike('title',`%${q.q.trim().replace(/[,%()]/g,'')}%`);
    if(q.cursor){const c=this.cursor(q.cursor);b=asc?b.or(`created_at.gt.${c.t},and(created_at.eq.${c.t},id.gt.${c.id})`):b.or(`created_at.lt.${c.t},and(created_at.eq.${c.t},id.lt.${c.id})`);}
    const {data,error}=await b;if(error)throw new BadRequestException('Unable to retrieve Archive stories.');
    const rows=await this.authors(data??[]);return this.page(await this.attachEngagement(rows,viewer?.id),limit);
  }
  async get(id:string,viewer?:AuthenticatedUser){const {data,error}=await this.db.createPublicClient().from('archive_stories').select(FIELDS).eq('id',id).eq('status','published').is('deleted_at',null).maybeSingle();
    if(error)throw new BadRequestException('Unable to retrieve Archive story.');if(!data)throw new NotFoundException('Archive story not found.');
    const rows=await this.authors([data]);return {data:(await this.attachEngagement(rows,viewer?.id))[0]};}
  async comments(id:string,q:ListArchivesQueryDto){await this.visible(id);const limit=q.limit??20;let b=this.db.createPublicClient().from('archive_comments').select(COMMENTS).eq('story_id',id).eq('status','published').order('created_at').order('id').limit(limit+1);
    if(q.cursor){const c=this.cursor(q.cursor);b=b.or(`created_at.gt.${c.t},and(created_at.eq.${c.t},id.gt.${c.id})`);}
    const {data,error}=await b;if(error)throw new BadRequestException('Unable to retrieve Archive comments.');
    const rows=await this.commentAuthors(data??[]),page=rows.slice(0,limit),last=page.at(-1);
    return {data:page,pagination:{limit,nextCursor:(rows.length>limit&&last)?this.encode(last.createdAt,last.id):null}};}
  async create(u:AuthenticatedUser,d:CreateArchiveStoryDto){
    if(d.coverImagePath!==undefined)this.imagePath(d.coverImagePath,u.id);
    const {data,error}=await this.db.createUserClient(u.accessToken).from('archive_stories').insert({author_id:u.id,title:d.title.trim(),location:d.location.trim(),story_year:d.storyYear,category:d.category,kit:d.kit?.trim()??null,pull_quote:d.pullQuote?.trim()??null,content:d.content.trim(),cover_image_path:d.coverImagePath??null}).select(FIELDS).single();
    if(error||!data)throw new BadRequestException('Unable to submit Archive story.');return {data:(await this.authors([data]))[0]};}
  async update(u:AuthenticatedUser,id:string,d:UpdateArchiveStoryDto){if(!Object.keys(d).length)throw new BadRequestException('At least one editable story field is required.');
    if(d.coverImagePath!==undefined) this.imagePath(d.coverImagePath,u.id);await this.owner(u,id);
    const p:any={updated_at:new Date().toISOString()};for(const [k,v] of Object.entries({title:d.title?.trim(),location:d.location?.trim(),story_year:d.storyYear,category:d.category,kit:d.kit?.trim()??(d.kit===null?null:undefined),pull_quote:d.pullQuote?.trim()??(d.pullQuote===null?null:undefined),content:d.content?.trim(),cover_image_path:d.coverImagePath}))if(v!==undefined)p[k]=v;
    const {data,error}=await this.db.createUserClient(u.accessToken).from('archive_stories').update(p).eq('id',id).eq('author_id',u.id).select(FIELDS).single();
    if(error||!data)throw new BadRequestException('Unable to update Archive story.');return {data:(await this.authors([data]))[0]};}
  async remove(u:AuthenticatedUser,id:string){const s=await this.getForMutation(u,id);if(s.author_id!==u.id&&u.role!=='admin')throw new ForbiddenException('You can only delete your own Archive stories.');
    if(u.role==='admin'){
      const {error}=await this.db.admin.rpc('moderate_content',{p_admin_id:u.id,p_target_type:'archive_story',p_target_id:id,p_action:'remove',p_reason:'Admin deleted Archive story'});
      if(error)throw new BadRequestException('Unable to delete Archive story.');
    }else{
      const {data,error}=await this.db.createUserClient(u.accessToken).from('archive_stories')
        .update({status:'deleted',deleted_at:new Date().toISOString(),updated_at:new Date().toISOString()})
        .eq('id',id).eq('author_id',u.id).eq('status','published').is('deleted_at',null)
        .select('id').maybeSingle();
      if(error)throw new BadRequestException('Unable to delete Archive story.');
      if(!data)throw new NotFoundException('Archive story is no longer available.');
    }
    return {data:{id,deleted:true}};}
  async comment(u:AuthenticatedUser,id:string,d:CreateArchiveCommentDto){await this.visible(id);const {data,error}=await this.db.createUserClient(u.accessToken).from('archive_comments').insert({story_id:id,author_id:u.id,content:d.content.trim()}).select(COMMENTS).single();
    if(error||!data)throw new BadRequestException('Unable to create Archive comment.');return {data:(await this.commentAuthors([data]))[0]};}
  async interact(u:AuthenticatedUser,id:string,table:Interaction,enabled:boolean){await this.visible(id);const c=this.db.createUserClient(u.accessToken);
    const r=enabled?await c.from(table).upsert({story_id:id,user_id:u.id},{onConflict:'story_id,user_id',ignoreDuplicates:true}):await c.from(table).delete().eq('story_id',id).eq('user_id',u.id);
    if(r.error)throw new BadRequestException('Unable to save Archive interaction.');return {data:{storyId:id,active:enabled}};}
  async read(u:AuthenticatedUser,id:string){await this.visible(id);const now=new Date().toISOString();const {error}=await this.db.createUserClient(u.accessToken).from('archive_reads').upsert({story_id:id,user_id:u.id,last_read_at:now},{onConflict:'story_id,user_id'});
    if(error)throw new BadRequestException('Unable to record reading history.');return {data:{storyId:id,recorded:true,lastReadAt:now}};}
  async memberStories(u:AuthenticatedUser,q:ListArchivesQueryDto,table:'archive_bookmarks'|'archive_reads'){const limit=q.limit??20,col=table==='archive_reads'?'last_read_at':'created_at';
    let b=this.db.createUserClient(u.accessToken).from(table).select(`story_id,${col},story:archive_stories!inner(${FIELDS})`).eq('user_id',u.id).eq('story.status','published').is('story.deleted_at',null).order(col,{ascending:false}).order('story_id',{ascending:false}).limit(limit+1);
    if(q.cursor){const c=this.cursor(q.cursor);b=b.or(`${col}.lt.${c.t},and(${col}.eq.${c.t},story_id.lt.${c.id})`);}
    const {data,error}=await b;if(error)throw new BadRequestException('Unable to retrieve saved Archive stories.');
    const rows=data??[],stories=await this.authors(rows.map((r:any)=>r.story)),mapped=rows.map((r:any,i:number)=>({story:stories[i],[col]:r[col]})),page=mapped.slice(0,limit),last=page.at(-1);
    return {data:page,pagination:{limit,nextCursor:rows.length>limit&&last?this.encode(last[col],last.story.id):null}};}
  private async visible(id:string){const {data,error}=await this.db.createPublicClient().from('archive_stories').select('id').eq('id',id).eq('status','published').is('deleted_at',null).maybeSingle();if(error)throw new BadRequestException('Unable to verify Archive story.');if(!data)throw new NotFoundException('Archive story not found.');}
  private async getForMutation(u:AuthenticatedUser,id:string){const c=u.role==='admin'?this.db.admin:this.db.createUserClient(u.accessToken);const {data,error}=await c.from('archive_stories').select('id,author_id,status,deleted_at').eq('id',id).maybeSingle();if(error)throw new BadRequestException('Unable to retrieve Archive story.');if(!data||data.status!=='published'||data.deleted_at)throw new NotFoundException('Archive story not found.');return data;}
  private async owner(u:AuthenticatedUser,id:string){const s=await this.getForMutation(u,id);if(s.author_id!==u.id)throw new ForbiddenException('You can only edit your own Archive stories.');}
  private imagePath(path:string,id:string){
    const prefix=`archives/${id}/`;
    if(!path.startsWith(prefix))throw new ForbiddenException('Archive cover images must belong to the authenticated member.');
    const objectPath=path.slice(prefix.length);
    const segments=objectPath.split('/');
    const invalid=path!==path.trim()||path.length>500||/[\\\\\u0000-\u001f]/.test(path)||!objectPath||objectPath.includes('..')||segments.some(segment=>!segment||segment==='.'||segment==='..'||segment!==segment.trim());
    if(invalid)throw new BadRequestException('Archive cover image path must identify a valid object, not a folder or directory traversal path.');
  }
  private async authors(rows:any[]){const ids=[...new Set(rows.map(r=>r.author_id))];const {data,error}=ids.length?await this.db.createPublicClient().from('profiles').select('id,username,display_name,avatar_url,is_verified').in('id',ids):{data:[],error:null};if(error)throw new BadRequestException('Unable to retrieve Archive authors.');
    const m=new Map((data??[]).map((p:any)=>[p.id,p]));return rows.map(r=>({id:r.id,authorId:r.author_id,author:m.get(r.author_id)??null,title:r.title,location:r.location,storyYear:r.story_year,category:r.category,kit:r.kit,pullQuote:r.pull_quote,content:r.content,coverImagePath:r.cover_image_path,status:r.status,featured:r.featured,createdAt:r.created_at,updatedAt:r.updated_at}));}
  private async attachEngagement(stories:any[],viewerId?:string){
    if(!stories.length)return stories;
    const {data,error}=await this.db.admin.rpc('get_content_engagement',{
      p_post_ids:[],p_archive_ids:stories.map((story)=>story.id),p_viewer_id:viewerId??null,
    });
    if(error)throw new BadRequestException('Unable to retrieve Archive engagement.');
    const byId=new Map<string,any>((data??[]).map((row:any)=>[row.content_id,row] as [string,any]));
    return stories.map((story)=>{
      const stats=byId.get(story.id);
      return {...story,likeCount:Number(stats?.like_count??0),commentCount:Number(stats?.comment_count??0),likedByMe:stats?.liked_by_me===true};
    });
  }
  private async commentAuthors(rows:any[]){const ids=[...new Set(rows.map(r=>r.author_id))];const {data,error}=ids.length?await this.db.createPublicClient().from('profiles').select('id,username,display_name,avatar_url,is_verified').in('id',ids):{data:[],error:null};if(error)throw new BadRequestException('Unable to retrieve Archive comment authors.');const m=new Map((data??[]).map((p:any)=>[p.id,p]));return rows.map(r=>({id:r.id,storyId:r.story_id,authorId:r.author_id,author:m.get(r.author_id)??null,content:r.content,createdAt:r.created_at,updatedAt:r.updated_at}));}
  private page(rows:any[],limit:number){const page=rows.slice(0,limit),last=page.at(-1);return {data:page,pagination:{limit,nextCursor:rows.length>limit&&last?this.encode(last.createdAt,last.id):null}};}
  private encode(t:string,id:string){return Buffer.from(JSON.stringify({t,id})).toString('base64url');}
  private cursor(v:string):{t:string,id:string}{try{const x=JSON.parse(Buffer.from(v,'base64url').toString());if(typeof x.t!=='string'||Number.isNaN(Date.parse(x.t))||!IsUuid(x.id))throw Error();return x;}catch{throw new BadRequestException('The Archive pagination cursor is invalid.');}}
}
function IsUuid(v:unknown):v is string{return typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v);}
