import { Controller, Get, Query } from '@nestjs/common';
import { IsIn, IsOptional } from 'class-validator';
import { CategoriesService } from './categories.service';

class ListCategoriesQueryDto {
  @IsOptional()
  @IsIn(['community', 'archives'])
  section?: 'community' | 'archives';
}

@Controller('categories')
export class CategoriesController {
  constructor(private readonly service: CategoriesService) {}

  @Get()
  list(@Query() query: ListCategoriesQueryDto) {
    return this.service.list(query.section);
  }
}
