import {
  Body, Controller, Delete, Get, Header, Param, ParseUUIDPipe, Patch, Post, Put, Query, UseGuards,
} from '@nestjs/common';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { SupabaseAuthGuard } from '../auth/guards/supabase-auth.guard';
import { OptionalSupabaseAuthGuard } from '../auth/guards/optional-supabase-auth.guard';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { CommentsService } from '../comments/comments.service';
import { CreatePostCommentDto } from './dto/create-post-comment.dto';
import { CreatePostDto } from './dto/create-post.dto';
import { ListPostsQueryDto } from './dto/list-posts-query.dto';
import { UpdatePostDto } from './dto/update-post.dto';
import { PostsService } from './posts.service';

@Controller()
export class PostsController {
  constructor(
    private readonly postsService: PostsService,
    private readonly commentsService: CommentsService,
  ) {}

  @Get('posts')
  @UseGuards(OptionalSupabaseAuthGuard)
  @Header('Cache-Control', 'private, no-store')
  listPosts(@Query() query: ListPostsQueryDto, @CurrentUser() user?: AuthenticatedUser) {
    return this.postsService.listPosts(query, user);
  }

  @Get('posts/:postId')
  @UseGuards(OptionalSupabaseAuthGuard)
  @Header('Cache-Control', 'private, no-store')
  getPost(@Param('postId', ParseUUIDPipe) postId: string, @CurrentUser() user?: AuthenticatedUser) {
    return this.postsService.getPost(postId, user);
  }

  @Get('posts/:postId/comments')
  @UseGuards(OptionalSupabaseAuthGuard)
  @Header('Cache-Control', 'private, no-store')
  listComments(
    @Param('postId', ParseUUIDPipe) postId: string,
    @Query() query: ListPostsQueryDto,
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    return this.commentsService.list('post', postId, query, user);
  }

  @Get('posts/:postId/comments/:commentId/replies')
  @UseGuards(OptionalSupabaseAuthGuard)
  @Header('Cache-Control', 'private, no-store')
  listReplies(
    @Param('postId', ParseUUIDPipe) postId: string,
    @Param('commentId', ParseUUIDPipe) commentId: string,
    @Query() query: ListPostsQueryDto,
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    return this.commentsService.replies('post', postId, commentId, query, user);
  }

  @Post('posts')
  @UseGuards(SupabaseAuthGuard)
  createPost(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreatePostDto) {
    return this.postsService.createPost(user, dto);
  }

  @Patch('posts/:postId')
  @UseGuards(SupabaseAuthGuard)
  updatePost(
    @CurrentUser() user: AuthenticatedUser,
    @Param('postId', ParseUUIDPipe) postId: string,
    @Body() dto: UpdatePostDto,
  ) {
    return this.postsService.updatePost(user, postId, dto);
  }

  @Delete('posts/:postId')
  @UseGuards(SupabaseAuthGuard)
  deletePost(@CurrentUser() user: AuthenticatedUser, @Param('postId', ParseUUIDPipe) postId: string) {
    return this.postsService.deletePost(user, postId);
  }

  @Post('posts/:postId/comments')
  @UseGuards(SupabaseAuthGuard)
  createComment(
    @CurrentUser() user: AuthenticatedUser,
    @Param('postId', ParseUUIDPipe) postId: string,
    @Body() dto: CreatePostCommentDto,
  ) {
    return this.commentsService.create(user, 'post', postId, dto.content, dto.parentId);
  }

  @Delete('posts/:postId/comments/:commentId')
  @UseGuards(SupabaseAuthGuard)
  deleteComment(
    @CurrentUser() user: AuthenticatedUser,
    @Param('postId', ParseUUIDPipe) postId: string,
    @Param('commentId', ParseUUIDPipe) commentId: string,
  ) {
    return this.commentsService.remove(user, 'post', postId, commentId);
  }

  @Put('posts/:postId/comments/:commentId/like')
  @UseGuards(SupabaseAuthGuard)
  likeComment(
    @CurrentUser() user: AuthenticatedUser,
    @Param('postId', ParseUUIDPipe) postId: string,
    @Param('commentId', ParseUUIDPipe) commentId: string,
  ) {
    return this.commentsService.setLike(user, 'post', postId, commentId, true);
  }

  @Delete('posts/:postId/comments/:commentId/like')
  @UseGuards(SupabaseAuthGuard)
  unlikeComment(
    @CurrentUser() user: AuthenticatedUser,
    @Param('postId', ParseUUIDPipe) postId: string,
    @Param('commentId', ParseUUIDPipe) commentId: string,
  ) {
    return this.commentsService.setLike(user, 'post', postId, commentId, false);
  }

  @Put('posts/:postId/like')
  @UseGuards(SupabaseAuthGuard)
  like(@CurrentUser() user: AuthenticatedUser, @Param('postId', ParseUUIDPipe) postId: string) {
    return this.postsService.setInteraction(user, postId, 'post_likes', true);
  }

  @Delete('posts/:postId/like')
  @UseGuards(SupabaseAuthGuard)
  unlike(@CurrentUser() user: AuthenticatedUser, @Param('postId', ParseUUIDPipe) postId: string) {
    return this.postsService.setInteraction(user, postId, 'post_likes', false);
  }

  @Put('posts/:postId/repost')
  @UseGuards(SupabaseAuthGuard)
  repost(@CurrentUser() user: AuthenticatedUser, @Param('postId', ParseUUIDPipe) postId: string) {
    return this.postsService.setInteraction(user, postId, 'post_reposts', true);
  }

  @Delete('posts/:postId/repost')
  @UseGuards(SupabaseAuthGuard)
  removeRepost(@CurrentUser() user: AuthenticatedUser, @Param('postId', ParseUUIDPipe) postId: string) {
    return this.postsService.setInteraction(user, postId, 'post_reposts', false);
  }

  @Put('posts/:postId/bookmark')
  @UseGuards(SupabaseAuthGuard)
  bookmark(@CurrentUser() user: AuthenticatedUser, @Param('postId', ParseUUIDPipe) postId: string) {
    return this.postsService.setInteraction(user, postId, 'post_bookmarks', true);
  }

  @Delete('posts/:postId/bookmark')
  @UseGuards(SupabaseAuthGuard)
  removeBookmark(@CurrentUser() user: AuthenticatedUser, @Param('postId', ParseUUIDPipe) postId: string) {
    return this.postsService.setInteraction(user, postId, 'post_bookmarks', false);
  }

  @Get('bookmarks/posts')
  @UseGuards(SupabaseAuthGuard)
  listBookmarks(@CurrentUser() user: AuthenticatedUser, @Query() query: ListPostsQueryDto) {
    return this.postsService.listBookmarks(user, query);
  }

  @Put('profiles/:profileId/follow')
  @UseGuards(SupabaseAuthGuard)
  follow(@CurrentUser() user: AuthenticatedUser, @Param('profileId', ParseUUIDPipe) profileId: string) {
    return this.postsService.setFollow(user, profileId, true);
  }

  @Delete('profiles/:profileId/follow')
  @UseGuards(SupabaseAuthGuard)
  unfollow(@CurrentUser() user: AuthenticatedUser, @Param('profileId', ParseUUIDPipe) profileId: string) {
    return this.postsService.setFollow(user, profileId, false);
  }

  @Get('profiles/:profileId/followers')
  listFollowers(@Param('profileId', ParseUUIDPipe) profileId: string, @Query() query: ListPostsQueryDto) {
    return this.postsService.listFollowProfiles(profileId, 'followers', query);
  }

  @Get('profiles/:profileId/following')
  listFollowing(@Param('profileId', ParseUUIDPipe) profileId: string, @Query() query: ListPostsQueryDto) {
    return this.postsService.listFollowProfiles(profileId, 'following', query);
  }
}
