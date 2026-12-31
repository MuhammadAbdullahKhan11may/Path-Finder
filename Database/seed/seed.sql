-- Demo student for local development only. Password: Demo@12345
-- Safe to run more than once.
INSERT INTO "User" ("id", "fullName", "email", "passwordHash", "updatedAt")
VALUES (gen_random_uuid(), 'Demo Student', 'demo@pathfinder.local', '$2b$10$.dTOudh.pG7wrf1uCGD3sONilV2dQDpJlVzfmzUhSPbhkpsiz15mK', now())
ON CONFLICT ("email") DO NOTHING;

INSERT INTO "StudentProfile" ("id", "userId", "educationLevel", "academicStream", "subjects", "grades", "interests", "skills", "budget", "preferredLocation", "careerGoals", "updatedAt")
SELECT gen_random_uuid(), "id", 'Intermediate', 'Pre-Engineering',
  ARRAY['Mathematics', 'Physics', 'Chemistry'], '{"Matric": "88%", "FSc Part 1": "82%"}'::jsonb,
  ARRAY['Technology', 'Robotics'], ARRAY['Problem solving'], 'PKR 200,000 per year', 'Lahore',
  'Work in technology and build useful products', now()
FROM "User" WHERE "email" = 'demo@pathfinder.local'
ON CONFLICT ("userId") DO NOTHING;
