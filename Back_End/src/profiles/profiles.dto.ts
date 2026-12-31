import { applyDecorators } from '@nestjs/common';
import { Transform } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { MaxJsonLength } from '../common/validators.js';

const Text = (max: number) =>
  applyDecorators(
    // Number inputs such as budget may arrive as numbers.
    Transform(({ value }) => (typeof value === 'number' ? String(value) : typeof value === 'string' ? value.trim() : value)),
    IsOptional(),
    IsString(),
    MaxLength(max),
  );

const TextList = () =>
  applyDecorators(
    Transform(({ value }) =>
      Array.isArray(value) ? value.map((v) => (typeof v === 'string' ? v.trim() : v)) : value,
    ),
    IsOptional(),
    IsArray(),
    ArrayMaxSize(50),
    IsString({ each: true }),
    IsNotEmpty({ each: true }),
    MaxLength(100, { each: true }),
  );

/** Omitted fields keep their value; null clears one. */
export class UpdateProfileDto {
  @Text(100) educationLevel?: string | null;
  @Text(100) academicStream?: string | null;
  @TextList() subjects?: string[] | null;
  /** Any JSON, e.g. { "Matric": "85%" }. */
  @IsOptional() @MaxJsonLength(5000) grades?: unknown;
  @TextList() interests?: string[] | null;
  @TextList() skills?: string[] | null;
  @Text(100) budget?: string | null;
  @Text(200) preferredLocation?: string | null;
  @Text(2000) careerGoals?: string | null;
}
