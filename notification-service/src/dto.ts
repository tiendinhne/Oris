import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger'
import { IsBoolean, IsIn, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator'

export class CreateNotificationDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID(undefined, { message: 'user_id phải là UUID hợp lệ' })
  user_id!: string

  @ApiProperty({ maxLength: 1000, example: 'Tài khoản của bạn đã được mở khóa' })
  @IsString({ message: 'message phải là chuỗi' })
  @MinLength(1, { message: 'message không được để trống' })
  @MaxLength(1000, { message: 'message tối đa 1000 ký tự' })
  message!: string

  @ApiPropertyOptional({ enum: ['SYSTEM', 'EMAIL'], default: 'SYSTEM' })
  @IsOptional()
  @IsIn(['SYSTEM', 'EMAIL'], { message: 'kind chỉ nhận SYSTEM hoặc EMAIL' })
  kind?: string
}

export class EventDto {
  @ApiProperty({ enum: ['LIKE', 'REPLY', 'REPOST', 'FOLLOW', 'MENTION'] })
  @IsIn(['LIKE', 'REPLY', 'REPOST', 'FOLLOW', 'MENTION'], { message: 'type không hợp lệ' })
  type!: string

  @ApiProperty({ format: 'uuid', description: 'Người nhận thông báo' })
  @IsUUID(undefined, { message: 'recipient_id phải là UUID hợp lệ' })
  recipient_id!: string

  @ApiProperty({ format: 'uuid', description: 'Người thực hiện hành động' })
  @IsUUID(undefined, { message: 'actor_id phải là UUID hợp lệ' })
  actor_id!: string

  @ApiProperty({ maxLength: 50, example: 'Nguyễn Văn A' })
  @IsString() @MaxLength(50)
  actor_name!: string

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional() @IsUUID(undefined, { message: 'post_id phải là UUID hợp lệ' })
  post_id?: string

  @ApiPropertyOptional({ description: 'true khi người dùng hoàn tác (bỏ thích, bỏ theo dõi...)' })
  @IsOptional() @IsBoolean()
  remove?: boolean

  @ApiPropertyOptional({ format: 'uuid', description: 'Id sự kiện; gửi lại cùng id thì bỏ qua (không tạo thông báo trùng)' })
  @IsOptional() @IsUUID(undefined, { message: 'event_id phải là UUID hợp lệ' })
  event_id?: string
}

export class UpdateSettingDto {
  @ApiPropertyOptional()
  @IsOptional() @IsBoolean({ message: 'enabled phải là true hoặc false' })
  enabled?: boolean

  @ApiPropertyOptional({ enum: ['EVERYONE', 'FOLLOWING'] })
  @IsOptional() @IsIn(['EVERYONE', 'FOLLOWING'], { message: 'scope chỉ nhận EVERYONE hoặc FOLLOWING' })
  scope?: string
}
