import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { validateEnvironment } from './config/env.validation';
import { SupabaseModule } from './supabase/supabase.module';
import { getSupabaseEnvFilePath } from './supabase/supabase.config';
import { HealthModule } from './health/health.module';
import { AuthModule } from './modules/auth/auth.module';
import { ProfilesModule } from './modules/profiles/profiles.module';
import { PostsModule } from './modules/posts/posts.module';
import { ArchivesModule } from './modules/archives/archives.module';
import { ReportsModule } from './modules/reports/reports.module';
import { EventsModule } from './modules/events/events.module';
import { ContactModule } from './modules/contact/contact.module';
import { UploadsModule } from './modules/uploads/uploads.module';
import { CategoriesModule } from './modules/categories/categories.module';

const supabaseEnvFilePath = getSupabaseEnvFilePath(
  process.env.SUPABASE_TARGET,
);

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: supabaseEnvFilePath,
      validate: validateEnvironment,
    }),
    SupabaseModule,
    HealthModule,
    AuthModule,
    ProfilesModule,
    PostsModule,
    ArchivesModule,
    ReportsModule,
    EventsModule,
    ContactModule,
    UploadsModule,
    CategoriesModule,
  ],
})
export class AppModule {}
