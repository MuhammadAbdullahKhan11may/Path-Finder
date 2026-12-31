import { plainToInstance, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsDefined,
  IsNotEmpty,
  IsObject,
  IsString,
  ValidateNested,
  validateSync,
} from 'class-validator';

class ProfileAnalysis {
  @IsString() @IsNotEmpty() summary: string;
}

class CareerRecommendation {
  @IsString() @IsNotEmpty() career: string;
  @IsString() @IsNotEmpty() reason: string;
  @IsArray() @IsString({ each: true }) requiredSkills: string[];
}

class DegreeOption {
  @IsString() @IsNotEmpty() degree: string;
  @IsString() @IsNotEmpty() reason: string;
}

class RoadmapStep {
  @IsString() @IsNotEmpty() duration: string;
  @IsString() @IsNotEmpty() goal: string;
  @IsArray() @IsString({ each: true }) tasks: string[];
}

export class RecommendationOutput {
  @IsDefined() @IsObject() @ValidateNested() @Type(() => ProfileAnalysis)
  profileAnalysis: ProfileAnalysis;

  @IsArray() @ArrayMaxSize(20) @IsString({ each: true })
  strengths: string[];

  @IsArray() @ArrayMaxSize(20) @IsString({ each: true })
  skillGaps: string[];

  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(10) @IsObject({ each: true }) @ValidateNested({ each: true })
  @Type(() => CareerRecommendation)
  careerRecommendations: CareerRecommendation[];

  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(10) @IsObject({ each: true }) @ValidateNested({ each: true })
  @Type(() => DegreeOption)
  degreeOptions: DegreeOption[];

  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(24) @IsObject({ each: true }) @ValidateNested({ each: true })
  @Type(() => RoadmapStep)
  roadmap: RoadmapStep[];
}

/** Returns null unless the text is JSON with exactly the agreed structure. Unknown fields are dropped. */
export function parseRecommendation(text: string): RecommendationOutput | null {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof json !== 'object' || json === null || Array.isArray(json)) return null;
  const output = plainToInstance(RecommendationOutput, json);
  return validateSync(output, { whitelist: true }).length ? null : output;
}

const text = { type: 'string' };
const texts = { type: 'array', items: text };
const object = (properties: Record<string, unknown>) => ({
  type: 'object',
  properties,
  required: Object.keys(properties),
});

/** The same structure as RecommendationOutput, as the JSON Schema sent to Gemini. */
export const recommendationJsonSchema = object({
  profileAnalysis: object({ summary: text }),
  strengths: texts,
  skillGaps: texts,
  careerRecommendations: {
    type: 'array',
    minItems: 1,
    maxItems: 3,
    items: object({ career: text, reason: text, requiredSkills: texts }),
  },
  degreeOptions: {
    type: 'array',
    minItems: 1,
    maxItems: 5,
    items: object({ degree: text, reason: text }),
  },
  roadmap: {
    type: 'array',
    minItems: 1,
    maxItems: 6,
    items: object({ duration: text, goal: text, tasks: texts }),
  },
});
