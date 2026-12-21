import { Global, Module } from '@nestjs/common';
import { CourseListCache } from './course-list-cache.service';

@Global()
@Module({
  providers: [CourseListCache],
  exports: [CourseListCache],
})
export class AppCacheModule {}
