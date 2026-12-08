BEGIN;

CREATE VIEW student_overview AS
SELECT u.id                                   AS user_id,
       u.email,
       u.name                                 AS student_name,
       u.email_verified                       AS verified,
       u.verified_at,
       u.created_at                           AS joined,
       (SELECT count(*) FROM assessments a WHERE a.user_id = u.id AND a.kind = 'field')    AS field_tests,
       (SELECT count(*) FROM assessments a WHERE a.user_id = u.id AND a.kind = 'career')   AS career_tests,
       (SELECT count(*) FROM assessments a WHERE a.user_id = u.id AND a.kind = 'programs') AS program_recommendations,
       (SELECT count(*) FROM assessments a WHERE a.user_id = u.id AND a.kind = 'skillgap') AS skill_gap_checks,
       (SELECT count(*) FROM journeys j WHERE j.user_id = u.id)                            AS fields_explored,
       (SELECT max(a.created_at) FROM assessments a WHERE a.user_id = u.id)                AS last_activity
FROM users u;

CREATE VIEW field_results AS
SELECT a.id                                                              AS assessment_id,
       u.email,
       u.name                                                            AS student_name,
       a.created_at                                                      AS taken_at,
       a.result -> 'top_fields' -> 0 ->> 'field'                         AS top_field,
       round((a.result -> 'top_fields' -> 0 ->> 'probability')::numeric * 100, 1) AS top_field_pct,
       a.result -> 'top_fields' -> 1 ->> 'field'                         AS second_field,
       round((a.result -> 'top_fields' -> 1 ->> 'probability')::numeric * 100, 1) AS second_field_pct,
       a.result -> 'top_fields' -> 2 ->> 'field'                         AS third_field,
       round((a.result -> 'top_fields' -> 2 ->> 'probability')::numeric * 100, 1) AS third_field_pct
FROM assessments a
JOIN users u ON u.id = a.user_id
WHERE a.kind = 'field';

CREATE VIEW career_results AS
SELECT a.id                                                         AS assessment_id,
       u.email,
       u.name                                                       AS student_name,
       a.created_at                                                 AS taken_at,
       a.result ->> 'field'                                         AS field,
       a.result -> 'careers' -> 0 ->> 'title'                       AS top_career,
       round((a.result -> 'careers' -> 0 ->> 'match')::numeric * 100, 1) AS top_career_match_pct,
       a.result -> 'careers' -> 1 ->> 'title'                       AS second_career,
       round((a.result -> 'careers' -> 1 ->> 'match')::numeric * 100, 1) AS second_career_match_pct,
       a.result -> 'careers' -> 2 ->> 'title'                       AS third_career,
       round((a.result -> 'careers' -> 2 ->> 'match')::numeric * 100, 1) AS third_career_match_pct
FROM assessments a
JOIN users u ON u.id = a.user_id
WHERE a.kind = 'career';

CREATE VIEW program_results AS
SELECT a.id                         AS assessment_id,
       u.email,
       u.name                       AS student_name,
       a.created_at                 AS taken_at,
       a.result ->> 'field'         AS field,
       a.result ->> 'top_career'    AS top_career,
       (SELECT string_agg(p ->> 'name', ', ' ORDER BY i)
          FROM json_array_elements(CASE WHEN json_typeof(a.result -> 'programs') = 'array'
                                        THEN a.result -> 'programs' ELSE '[]'::json END) WITH ORDINALITY t(p, i)
       )                            AS recommended_programs,
       (SELECT count(*)
          FROM json_array_elements(CASE WHEN json_typeof(a.result -> 'programs') = 'array'
                                        THEN a.result -> 'programs' ELSE '[]'::json END) p
         WHERE p ->> 'eligibility' = 'eligible'
       )                            AS eligible_program_count
FROM assessments a
JOIN users u ON u.id = a.user_id
WHERE a.kind = 'programs';

CREATE VIEW skill_gap_results AS
SELECT a.id                                                AS assessment_id,
       u.email,
       u.name                                              AS student_name,
       a.created_at                                        AS taken_at,
       a.result ->> 'career'                               AS career,
       round((a.result ->> 'readiness')::numeric * 100, 1) AS readiness_pct,
       (SELECT string_agg(CASE json_typeof(s) WHEN 'string' THEN s #>> '{}' ELSE s ->> 'name' END, ', ' ORDER BY i)
          FROM json_array_elements(CASE WHEN json_typeof(a.result -> 'todo') = 'array'
                                        THEN a.result -> 'todo' ELSE '[]'::json END) WITH ORDINALITY t(s, i)
       )                                                   AS skills_to_work_on
FROM assessments a
JOIN users u ON u.id = a.user_id
WHERE a.kind = 'skillgap';

COMMENT ON VIEW student_overview IS 'Readable summary per student: account details (no password hash or avatar) and how many results of each kind they have. Read-only view over users, assessments, journeys.';
COMMENT ON VIEW field_results IS 'One row per field-questionnaire result: the top 3 predicted fields with probability %. Unpacks assessments.result (kind = field).';
COMMENT ON VIEW career_results IS 'One row per career-stage result: the field and top 3 careers with match %. Unpacks assessments.result (kind = career).';
COMMENT ON VIEW program_results IS 'One row per program recommendation: field, top career and the recommended programs in order. Unpacks assessments.result (kind = programs).';
COMMENT ON VIEW skill_gap_results IS 'One row per skill-gap check: career, readiness % and the skills still to work on. Unpacks assessments.result (kind = skillgap).';

COMMIT;
