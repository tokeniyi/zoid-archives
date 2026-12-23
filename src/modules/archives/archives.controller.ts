import { Body, Controller, Delete, Get, Header, Param, ParseUUIDPipe, Patch, Post, Put, Query, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { SupabaseAuthGuard } from '../auth/guards/supabase-auth.guard';
import { OptionalSupabaseAuthGuard } from '../auth/guards/optional-supabase-auth.guard';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { CommentsService } from '../comments/comments.service';
import { ArchivesService } from './archives.service';
import { CreateArchiveStoryDto, ListArchivesQueryDto, UpdateArchiveStoryDto, CreateArchiveCommentDto } from './archives.dto';

@Controller()
export class ArchivesController {
  constructor(
    private readonly service: ArchivesService,
    private readonly commentsService: CommentsService,
  ) {}

  @Get('archives')
  @UseGuards(OptionalSupabaseAuthGuard)
  @Header('Cache-Control', 'private, no-store')
  list(@Query() q: ListArchivesQueryDto, @CurrentUser() u?: AuthenticatedUser) {
    return this.service.list(q, u);
  }

  @Get('archives/reading-history')
  @UseGuards(SupabaseAuthGuard)
  history(@CurrentUser() u: AuthenticatedUser, @Query() q: ListArchivesQueryDto) {
    return this.service.memberStories(u, q, 'archive_reads');
  }

  @Get('archives/:id')
  @UseGuards(OptionalSupabaseAuthGuard)
  @Header('Cache-Control', 'private, no-store')
  get(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() u?: AuthenticatedUser) {
    return this.service.get(id, u);
  }

  @Get('archives/:id/comments')
  @UseGuards(OptionalSupabaseAuthGuard)
  @Header('Cache-Control', 'private, no-store')
  comments(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() q: ListArchivesQueryDto,
    @CurrentUser() u?: AuthenticatedUser,
  ) {
    return this.commentsService.list('archive', id, q, u);
  }

  @Get('archives/:id/comments/:commentId/replies')
  @UseGuards(OptionalSupabaseAuthGuard)
  @Header('Cache-Control', 'private, no-store')
  replies(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('commentId', ParseUUIDPipe) commentId: string,
    @Query() q: ListArchivesQueryDto,
    @CurrentUser() u?: AuthenticatedUser,
  ) {
    return this.commentsService.replies('archive', id, commentId, q, u);
  }

  @Post('archives/submissions')
  @UseGuards(SupabaseAuthGuard)
  create(@CurrentUser() u: AuthenticatedUser, @Body() dto: CreateArchiveStoryDto) {
    return this.service.create(u, dto);
  }

  @Patch('archives/:id')
  @UseGuards(SupabaseAuthGuard)
  update(@CurrentUser() u: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateArchiveStoryDto) {
    return this.service.update(u, id, dto);
  }

  @Delete('archives/:id')
  @UseGuards(SupabaseAuthGuard)
  remove(@CurrentUser() u: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.remove(u, id);
  }

  @Post('archives/:id/comments')
  @UseGuards(SupabaseAuthGuard)
  comment(@CurrentUser() u: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CreateArchiveCommentDto) {
    return this.commentsService.create(u, 'archive', id, dto.content, dto.parentId);
  }

  @Delete('archives/:id/comments/:commentId')
  @UseGuards(SupabaseAuthGuard)
  deleteComment(
    @CurrentUser() u: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('commentId', ParseUUIDPipe) commentId: string,
  ) {
    return this.commentsService.remove(u, 'archive', id, commentId);
  }

  @Put('archives/:id/comments/:commentId/like')
  @UseGuards(SupabaseAuthGuard)
  likeComment(
    @CurrentUser() u: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('commentId', ParseUUIDPipe) commentId: string,
  ) {
    return this.commentsService.setLike(u, 'archive', id, commentId, true);
  }

  @Delete('archives/:id/comments/:commentId/like')
  @UseGuards(SupabaseAuthGuard)
  unlikeComment(
    @CurrentUser() u: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('commentId', ParseUUIDPipe) commentId: string,
  ) {
    return this.commentsService.setLike(u, 'archive', id, commentId, false);
  }

  @Put('archives/:id/like')
  @UseGuards(SupabaseAuthGuard)
  like(@CurrentUser() u: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.interact(u, id, 'archive_likes', true);
  }

  @Delete('archives/:id/like')
  @UseGuards(SupabaseAuthGuard)
  unlike(@CurrentUser() u: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.interact(u, id, 'archive_likes', false);
  }

  @Put('archives/:id/bookmark')
  @UseGuards(SupabaseAuthGuard)
  bookmark(@CurrentUser() u: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.interact(u, id, 'archive_bookmarks', true);
  }

  @Delete('archives/:id/bookmark')
  @UseGuards(SupabaseAuthGuard)
  unbookmark(@CurrentUser() u: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.interact(u, id, 'archive_bookmarks', false);
  }

  @Put('archives/:id/read')
  @UseGuards(SupabaseAuthGuard)
  read(@CurrentUser() u: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.read(u, id);
  }

  @Get('bookmarks/archives')
  @UseGuards(SupabaseAuthGuard)
  bookmarks(@CurrentUser() u: AuthenticatedUser, @Query() q: ListArchivesQueryDto) {
    return this.service.memberStories(u, q, 'archive_bookmarks');
  }
}
