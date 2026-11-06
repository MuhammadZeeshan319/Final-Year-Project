-- Edu Path: create the PostgreSQL database and its login role.  Run ONCE as the postgres superuser:
--   psql -U postgres -f database/setup_postgres.sql
-- Change the password below first, and put the same one in backend/.env (DATABASE_URL).
-- Tables are NOT created here: the backend creates them on startup (db.init_db()).

CREATE ROLE edupath WITH LOGIN PASSWORD 'change-me';
CREATE DATABASE edupath OWNER edupath ENCODING 'UTF8';

\connect edupath
-- PostgreSQL 15+: only the owner may create tables in the public schema
ALTER SCHEMA public OWNER TO edupath;
