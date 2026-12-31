import { IsDefined, IsObject, ValidateBy } from 'class-validator';
import { isFilled, MaxJsonLength } from '../common/validators.js';

export const REQUIRED_SECTIONS = ['academicBackground', 'interests', 'skills', 'careerGoals'] as const;

const missingSections = (answers: unknown) =>
  REQUIRED_SECTIONS.filter((s) => !isFilled((answers as Record<string, unknown> | null)?.[s]));

export class CreateAssessmentDto {
  /** Each required section may be text, a list or an object. Extra sections are kept. */
  @IsDefined()
  @IsObject()
  @MaxJsonLength(20_000)
  @ValidateBy({
    name: 'hasRequiredSections',
    validator: {
      validate: (value) => missingSections(value).length === 0,
      defaultMessage: (args) => `answers is missing: ${missingSections(args?.value).join(', ')}`,
    },
  })
  answers: Record<string, unknown>;
}
